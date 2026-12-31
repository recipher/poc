// A Live Schedule becomes a Pay run, or a new version of one: `receive`
// (`receive.server.ts`) hands it Entities' `Schedule approved` and
// `Schedule announced`, alike.
import { newId, SYSTEM } from "@poc/db";
import type {
  ScheduleEvent,
  ScheduleMilestone,
  ScheduleRecord,
} from "@poc/events";
import { addChange } from "@poc/history";
import type { Kysely, Selectable, Transaction } from "kysely";

import type { DB, PayRunMilestones, PayRuns } from "../../db/types.ts";
import type { CycleKind, VersionMilestone } from "../lib/pay-runs.ts";
import {
  milestoneFields,
  payRunFields,
  payRunMilestoneRecord,
  payRunRecord,
  supersessionReason,
} from "./pay-run-history.server.ts";
import { lockCycle } from "./pay-run-snapshot.server.ts";
import {
  announcePayRunAdded,
  announcePayRunChanged,
} from "./track-events.server.ts";

/**
 * Which kind of Cycle `schedule` plans: an Off-cycle's when it names one,
 * else a Supplementary cycle's when it names one, else its Pay group's
 * Regular cycle's.
 */
function cycleKindOf(schedule: ScheduleRecord): CycleKind {
  if (schedule.offCycleId !== null) return "off-cycle";
  if (schedule.supplementaryCycleId !== null) return "supplementary";
  return "regular";
}

/** `schedule`'s Milestones, in order. */
const inOrder = (schedule: ScheduleRecord) =>
  [...schedule.milestones].sort((a, b) => a.position - b.position);

/**
 * Takes in the Live Schedule an Event carries, in one transaction, by its
 * schedule key: its Pay group's and Pay period's for a Regular cycle, its
 * Supplementary cycle's and Pay period's for a Supplementary cycle, or its
 * Off-cycle's.
 *
 * - **No Pay run holds the key** (a backfilled version 2 or later too):
 *   it makes one, with an id of Track's own, the Schedule's id, version
 *   number, Pay period and Pay date, and its Milestones in order, each
 *   Pending, none skipped for a date already past. Its History, and each
 *   Milestone's, starts with an `added` Change by System. No snapshot.
 * - **A higher version**: it supersedes the Pay run in place (see
 *   `supersede`).
 * - **A lower version**, arriving late: the Pay run stays as it is, and
 *   the version is kept as a Superseded snapshot of its plan alone, once
 *   however often it comes, with no Change.
 * - **The same version**, delivered again: it fills in the Parties of live
 *   Milestones that lack them (see `fillInParties`), and nothing else.
 *
 * A Pay run made announces `Pay run added`, and one superseded `Pay run
 * changed`, in the same transaction (ADR 0068); nothing else does.
 *
 * It names its Pay group, Supplementary cycle and Off-cycle by Entities'
 * ids, with no foreign key to a Copy, so a Schedule that arrives before
 * them still lands.
 */
export async function receiveSchedule(
  db: Kysely<DB>,
  event: ScheduleEvent,
): Promise<void> {
  const { schedule } = event.detail;
  await db.transaction().execute(async (trx) => {
    const cycleId = schedule.offCycleId ?? schedule.supplementaryCycleId;
    if (cycleId !== null) await lockCycle(trx, cycleId);
    // `on conflict do nothing` with no target: a duplicate `schedule_id`
    // and a schedule key already held alike insert nothing.
    const added = await trx
      .insertInto("payRuns")
      .values({
        id: newId(),
        cycleKind: cycleKindOf(schedule),
        payGroupId: schedule.payGroupId,
        supplementaryCycleId: schedule.supplementaryCycleId,
        offCycleId: schedule.offCycleId,
        periodFirstDay: schedule.periodFirstDay,
        periodLastDay: schedule.periodLastDay,
        payDate: schedule.payDate,
        scheduleId: schedule.id,
        scheduleNumber: schedule.number,
      })
      .onConflict((conflict) => conflict.doNothing())
      .returningAll()
      .executeTakeFirst();
    if (added) {
      await addChange(trx, {
        record: payRunRecord,
        kind: "added",
        by: SYSTEM,
        before: null,
        after: payRunFields(added),
      });
      await addMilestones(trx, added.id, inOrder(schedule));
      await announcePayRunAdded(trx, added.id);
      return;
    }

    const payRun = await heldPayRun(trx, schedule);
    if (!payRun) return;
    if (schedule.number === payRun.scheduleNumber) {
      if (schedule.id === payRun.scheduleId) {
        await fillInParties(trx, payRun.id, schedule);
      }
      return;
    }
    if (schedule.number < payRun.scheduleNumber) {
      await keepLateVersion(trx, payRun.id, schedule);
      return;
    }
    await supersede(trx, payRun, schedule);
    await announcePayRunChanged(trx, payRun.id);
  });
}

/** The Pay run of `schedule`'s schedule key, locked for the transaction. */
function heldPayRun(trx: Transaction<DB>, schedule: ScheduleRecord) {
  const cycleKind = cycleKindOf(schedule);
  let held = trx
    .selectFrom("payRuns")
    .selectAll()
    .where("cycleKind", "=", cycleKind);
  held =
    cycleKind === "off-cycle"
      ? held.where("offCycleId", "=", schedule.offCycleId)
      : held
          .where(
            cycleKind === "regular" ? "payGroupId" : "supplementaryCycleId",
            "=",
            cycleKind === "regular"
              ? schedule.payGroupId
              : schedule.supplementaryCycleId,
          )
          .where("periodFirstDay", "=", schedule.periodFirstDay);
  return held.forUpdate().executeTakeFirst();
}

/**
 * Adds `milestones` to the Pay run `payRunId`, each Pending, with an
 * `added` Change by System, giving `reason` if a supersession added it.
 */
async function addMilestones(
  trx: Transaction<DB>,
  payRunId: string,
  milestones: ScheduleMilestone[],
  reason?: string,
) {
  if (milestones.length === 0) return;
  const rows = await trx
    .insertInto("payRunMilestones")
    .values(
      milestones.map((milestone) => ({
        id: newId(),
        payRunId,
        position: milestone.position,
        name: milestone.name,
        side: milestone.side,
        role: milestone.role,
        plannedDate: milestone.plannedDate,
        parties: milestone.parties,
      })),
    )
    .returningAll()
    .execute();
  for (const row of rows) {
    await addChange(trx, {
      record: payRunMilestoneRecord,
      kind: "added",
      by: SYSTEM,
      reason,
      before: null,
      after: milestoneFields(row),
    });
  }
}

/**
 * Gives the live Milestones of the Pay run `payRunId`, which holds
 * `schedule`, the Parties `schedule` plans for their positions, only where
 * Track doesn't know them: those it took in before it kept Parties. As
 * Parties are part of the plan, not progress, it writes no Change, bumps no
 * version or updated time and announces nothing.
 */
async function fillInParties(
  trx: Transaction<DB>,
  payRunId: string,
  schedule: ScheduleRecord,
) {
  for (const { position, parties } of schedule.milestones) {
    await trx
      .updateTable("payRunMilestones")
      .set({ parties })
      .where("payRunId", "=", payRunId)
      .where("position", "=", position)
      .where("removed", "=", false)
      .where("parties", "is", null)
      .execute();
  }
}

/**
 * Keeps `schedule`, a version older than the Pay run `payRunId` holds, as
 * a Superseded snapshot of its plan alone: once, however often it comes.
 */
async function keepLateVersion(
  trx: Transaction<DB>,
  payRunId: string,
  schedule: ScheduleRecord,
) {
  await trx
    .insertInto("payRunVersions")
    .values({
      id: newId(),
      payRunId,
      scheduleId: schedule.id,
      scheduleNumber: schedule.number,
      payDate: schedule.payDate,
      periodFirstDay: schedule.periodFirstDay,
      periodLastDay: schedule.periodLastDay,
      plannedOnly: true,
      milestones: JSON.stringify(
        inOrder(schedule).map((milestone): VersionMilestone => ({
          position: milestone.position,
          name: milestone.name,
          side: milestone.side,
          role: milestone.role,
          plannedDate: milestone.plannedDate,
          parties: milestone.parties,
          state: null,
          reason: null,
          completedAt: null,
          completedBy: null,
        })),
      ),
    })
    .onConflict((conflict) => conflict.doNothing())
    .execute();
}

type MilestoneRow = Selectable<PayRunMilestones>;

/** A Milestone's name as matching compares it: trimmed, any case. */
const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * Which earlier Milestone each of `incoming` carries forward, by its index
 * in `incoming`: one to one, each of `earlier` used at most once. First
 * the Pay date's own to the Pay date's own, then the same Milestone role,
 * then the same name, trimmed and in any case; each in `incoming`'s order,
 * taking the first earlier one, in order, still unused.
 */
function carriedForward(
  earlier: MilestoneRow[],
  incoming: ScheduleMilestone[],
): Map<number, MilestoneRow> {
  const matched = new Map<number, MilestoneRow>();
  const used = new Set<string>();
  const pass = (
    matches: (from: MilestoneRow, to: ScheduleMilestone) => boolean,
  ) =>
    incoming.forEach((to, index) => {
      if (matched.has(index)) return;
      const from = earlier.find((row) => !used.has(row.id) && matches(row, to));
      if (!from) return;
      matched.set(index, from);
      used.add(from.id);
    });
  pass((from, to) => from.side === "pay-date" && to.side === "pay-date");
  pass((from, to) => to.role !== null && from.role === to.role);
  pass((from, to) => nameKey(from.name) === nameKey(to.name));
  return matched;
}

/**
 * Supersedes `payRun` with `schedule`, a higher Schedule version of its
 * key. The version it held is kept as a Superseded snapshot, its
 * Milestones' states, reasons and completion as they stand. The Pay run
 * keeps its id and Notes and takes the new version's id, number, Pay
 * period and Pay date. Each new Milestone carries forward the progress of
 * the earlier one `carriedForward` matches it to, onto its own plan; one
 * matched to none starts Pending, reopening a Completed Pay run; an
 * earlier one matched to none is marked removed, never deleted.
 *
 * Its History, by System, each Change giving the reason `Schedule version
 * N`: an `edited` Change to the Pay run, one to each carried-forward
 * Milestone whose name or planned date moved, an `added` Change to each
 * new Milestone and a `removed` Change to each dropped one.
 */
async function supersede(
  trx: Transaction<DB>,
  payRun: Selectable<PayRuns>,
  schedule: ScheduleRecord,
) {
  const reason = supersessionReason(schedule.number);
  const earlier = await trx
    .selectFrom("payRunMilestones")
    .selectAll()
    .where("payRunId", "=", payRun.id)
    .where("removed", "=", false)
    .orderBy("position")
    .forUpdate()
    .execute();

  await trx
    .insertInto("payRunVersions")
    .values({
      id: newId(),
      payRunId: payRun.id,
      scheduleId: payRun.scheduleId,
      scheduleNumber: payRun.scheduleNumber,
      payDate: payRun.payDate,
      periodFirstDay: payRun.periodFirstDay,
      periodLastDay: payRun.periodLastDay,
      plannedOnly: false,
      milestones: JSON.stringify(
        earlier.map((milestone): VersionMilestone => ({
          position: milestone.position,
          name: milestone.name,
          side: milestone.side,
          role: milestone.role,
          plannedDate: milestone.plannedDate,
          parties: milestone.parties,
          state: milestone.state,
          reason: milestone.reason,
          completedAt: milestone.completedAt?.toISOString() ?? null,
          completedBy: milestone.completedBy,
        })),
      ),
    })
    .onConflict((conflict) => conflict.doNothing())
    .execute();

  const updated = await trx
    .updateTable("payRuns")
    .set({
      scheduleId: schedule.id,
      scheduleNumber: schedule.number,
      payDate: schedule.payDate,
      periodFirstDay: schedule.periodFirstDay,
      periodLastDay: schedule.periodLastDay,
      version: payRun.version + 1,
      updatedAt: new Date(),
    })
    .where("id", "=", payRun.id)
    .returningAll()
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: payRunRecord,
    kind: "edited",
    by: SYSTEM,
    reason,
    before: payRunFields(payRun),
    after: payRunFields(updated),
  });

  const incoming = inOrder(schedule);
  const matched = carriedForward(earlier, incoming);
  const fresh: ScheduleMilestone[] = [];
  for (const [index, milestone] of incoming.entries()) {
    const from = matched.get(index);
    if (!from) {
      fresh.push(milestone);
      continue;
    }
    const moved =
      from.name !== milestone.name ||
      from.plannedDate !== milestone.plannedDate;
    const after = await trx
      .updateTable("payRunMilestones")
      .set({
        position: milestone.position,
        name: milestone.name,
        side: milestone.side,
        role: milestone.role,
        plannedDate: milestone.plannedDate,
        // Part of the plan, not progress: no Change, no version bump.
        parties: milestone.parties,
        ...(moved ? { version: from.version + 1, updatedAt: new Date() } : {}),
      })
      .where("id", "=", from.id)
      .returningAll()
      .executeTakeFirstOrThrow();
    if (moved) {
      await addChange(trx, {
        record: payRunMilestoneRecord,
        kind: "edited",
        by: SYSTEM,
        reason,
        before: milestoneFields(from),
        after: milestoneFields(after),
      });
    }
  }
  await addMilestones(trx, payRun.id, fresh, reason);

  const kept = new Set([...matched.values()].map(({ id }) => id));
  for (const dropped of earlier.filter(({ id }) => !kept.has(id))) {
    const after = await trx
      .updateTable("payRunMilestones")
      .set({
        removed: true,
        version: dropped.version + 1,
        updatedAt: new Date(),
      })
      .where("id", "=", dropped.id)
      .returningAll()
      .executeTakeFirstOrThrow();
    await addChange(trx, {
      record: payRunMilestoneRecord,
      kind: "removed",
      by: SYSTEM,
      reason,
      before: { ...milestoneFields(dropped), removed: false },
      after: { ...milestoneFields(after), removed: true },
    });
  }
}
