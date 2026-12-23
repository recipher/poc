// Approving a Pay group's Drafts, of its Cycles and Off-cycles: each
// becomes Live, the next version of its period or Off-cycle, Superseding
// the Live one before it (ADR 0057). Or discarding them.
import type { Author, Result } from "@poc/db";
import type { EntitiesEvent } from "@poc/events";
import {
  addToOutbox,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { todayInUtc, type PayPeriod } from "../lib/schedules/pay-periods.ts";
import {
  cycleScheduleKeyOf,
  offCycleScheduleKeyOf,
  sameCycle,
  type CycleKey,
  type OffCycleKey,
  type ScheduleKey,
} from "../lib/schedules/schedule-keys.ts";
import { ulid } from "../lib/ulid.ts";

import {
  recalculateDrafts,
  recalculateOffCycleDraft,
} from "./schedule-recalculation.server.ts";
import {
  addScheduleChange,
  cyclesOfPayGroup,
  discardDrafts,
  discardReasons,
  listOffCycleSchedulesIn,
  listSchedulesIn,
  lockPayGroupSchedules,
  offCyclesOfPayGroup,
  type ListedSchedule,
  type ListedVersion,
  type PayGroupLockRefusal,
  type PeriodSchedules,
} from "./schedule-records.server.ts";
import {
  liveScheduleRecords,
  scheduleEventOf,
} from "./schedule-events.server.ts";
import { inTransaction } from "./writes.server.ts";

/**
 * A Draft approved: its period's first day, none for an Off-cycle's, and
 * the version it became.
 */
export interface Approved {
  first: string | undefined;
  number: number;
}

/**
 * Why nothing was approved: the Pay group is unknown, it or its Legal
 * Entity is Archived, a chosen Draft's Supplementary cycle or Off-cycle
 * is Archived, a chosen period is wholly past (UTC), a chosen Off-cycle
 * Draft's Pay date, as moved, is before today (UTC: its Milestones past
 * don't count), or a chosen Draft isn't one of its Drafts any more
 * (replaced, discarded or approved since the page loaded). Out of date
 * Drafts are refused apart, named (`OutOfDateRefusal`).
 */
export type ApproveRefusal =
  | PayGroupLockRefusal
  | "supplementaryCycleArchived"
  | "offCycleArchived"
  | "periodPast"
  | "payDatePast"
  | "changed";

/**
 * A chosen Draft, Out of date: a Cycle's Pay period, with its Cycle, or
 * an Off-cycle's.
 */
export type OutOfDatePeriod =
  | (PayPeriod & { kind: "cycle"; cycle: CycleKey })
  | { kind: "off-cycle"; offCycle: OffCycleKey };

/**
 * Nothing approved, as these chosen Drafts are Out of date: by Cycle, the
 * Regular cycle first, then the Supplementary cycles as added, each by
 * period, then the Off-cycles, as added.
 */
export interface OutOfDateRefusal {
  ok: false;
  failure: "outOfDate";
  outOfDate: OutOfDatePeriod[];
}

export type ApproveSchedulesResult =
  Result<Approved[], ApproveRefusal> | OutOfDateRefusal;

/**
 * A chosen Draft, with its Schedule key, its Live and Superseded versions,
 * newest first, and whether its Supplementary cycle or Off-cycle is
 * Archived: a Cycle's, with its period, or an Off-cycle's.
 */
type Chosen = {
  key: ScheduleKey;
  archived: boolean;
  draft: Pick<ListedSchedule, "id" | "dates">;
  versions: Pick<ListedVersion, "id" | "dates" | "number" | "state">[];
} & (
  | { kind: "cycle"; cycle: CycleKey; period: PeriodSchedules }
  | { kind: "off-cycle"; offCycle: OffCycleKey }
);

/**
 * The Pay group's Drafts `draftIds`, of any of its Cycles and Off-cycles,
 * each by its Schedule key, in `trx`, once it holds the Pay group's row
 * lock: a refusal should it be unknown or Archived, or any id not be one
 * of its Drafts now.
 */
async function chosenDrafts(
  trx: Transaction<DB>,
  payGroupId: string,
  draftIds: readonly string[],
): Promise<Result<Chosen[], PayGroupLockRefusal | "changed">> {
  const refused = await lockPayGroupSchedules(trx, payGroupId);
  if (refused) return { ok: false, failure: refused };
  const chosen = new Set(draftIds);
  const drafts: Chosen[] = [];
  for (const { key: cycle, archived } of await cyclesOfPayGroup(
    trx,
    payGroupId,
  )) {
    for (const period of await listSchedulesIn(trx, cycle)) {
      if (period.draft && chosen.has(period.draft.id)) {
        drafts.push({
          kind: "cycle",
          cycle,
          period,
          key: cycleScheduleKeyOf(cycle, period.first),
          archived,
          draft: period.draft,
          versions: period.versions,
        });
      }
    }
  }
  for (const { key: offCycle, archived } of await offCyclesOfPayGroup(
    trx,
    payGroupId,
  )) {
    const { draft, versions } = await listOffCycleSchedulesIn(trx, offCycle);
    if (draft && chosen.has(draft.id)) {
      drafts.push({
        kind: "off-cycle",
        offCycle,
        key: offCycleScheduleKeyOf(offCycle),
        archived,
        draft,
        versions,
      });
    }
  }
  if (drafts.length !== chosen.size) return { ok: false, failure: "changed" };
  return { ok: true, value: drafts };
}

/** The Pay date of the Schedule `scheduleId`, where it landed. */
async function landedPayDateOf(trx: Transaction<DB>, scheduleId: string) {
  const { landed } = await trx
    .selectFrom("scheduleDates")
    .select("landed")
    .where("scheduleId", "=", scheduleId)
    .where("side", "=", "pay-date")
    .executeTakeFirstOrThrow();
  return landed;
}

/**
 * Approves the Pay group `payGroupId`'s Drafts `draftIds`, by `author`,
 * together in one transaction, once it holds the Pay group's row lock:
 * each becomes Live, numbered on from its period's last version (from 1),
 * and the Live Schedule it replaces, if any, Superseded. Each gets an
 * `approved` Change, from the Superseded dates, if any, to its own, each
 * with its number. Order and gaps don't matter. Nothing is approved if
 * any refusal applies, nor if any chosen Draft, recalculated, is Out of
 * date. The approved, by Cycle and period, then by Off-cycle.
 *
 * Given a `publisher`, it adds a `Schedule approved` for each to the
 * outbox in the same transaction, naming the Live Schedule it Superseded,
 * then drains the outbox to `publisher` once it commits (ADR 0044). The
 * seed gives none, so its approvals announce nothing, as its other
 * records don't: `npm run announce` announces them.
 */
export async function approveSchedules(
  db: Kysely<DB>,
  author: Author,
  payGroupId: string,
  draftIds: readonly string[],
  publisher?: Publisher<EntitiesEvent>,
): Promise<ApproveSchedulesResult> {
  const result = await approveIn(db, author, payGroupId, draftIds, publisher);
  if (result.ok && publisher) await drainAfterWrite(db, publisher);
  return result;
}

/**
 * `approveSchedules`' transaction, adding its Events to the outbox if
 * it's given a `publisher`.
 */
async function approveIn(
  db: Kysely<DB>,
  author: Author,
  payGroupId: string,
  draftIds: readonly string[],
  publisher: Publisher<EntitiesEvent> | undefined,
): Promise<ApproveSchedulesResult> {
  if (!ulid.test(payGroupId)) return { ok: false, failure: "notFound" };
  return inTransaction(db, async (trx) => {
    const chosen = await chosenDrafts(trx, payGroupId, draftIds);
    if (!chosen.ok) return chosen;
    const drafts = chosen.value;
    if (drafts.some((each) => each.kind === "cycle" && each.archived)) {
      return { ok: false, failure: "supplementaryCycleArchived" };
    }
    if (drafts.some((each) => each.kind === "off-cycle" && each.archived)) {
      return { ok: false, failure: "offCycleArchived" };
    }
    const today = todayInUtc();
    if (
      drafts.some((each) => each.kind === "cycle" && each.period.last < today)
    ) {
      return { ok: false, failure: "periodPast" };
    }
    for (const each of drafts) {
      if (
        each.kind === "off-cycle" &&
        (await landedPayDateOf(trx, each.draft.id)) < today
      ) {
        return { ok: false, failure: "payDatePast" };
      }
    }
    const outOfDate: OutOfDatePeriod[] = [];
    for (const { key: cycle } of await cyclesOfPayGroup(trx, payGroupId)) {
      const ofCycle = drafts.flatMap((each) =>
        each.kind === "cycle" && sameCycle(each.cycle, cycle)
          ? [each.period]
          : [],
      );
      if (ofCycle.length === 0) continue;
      outOfDate.push(
        ...(await recalculateDrafts(trx, cycle, ofCycle))
          .filter(({ draft }) => draft!.outOfDate)
          .map(({ first, last }) => ({
            kind: "cycle" as const,
            cycle,
            first,
            last,
          })),
      );
    }
    for (const each of drafts) {
      if (each.kind !== "off-cycle") continue;
      const reviewed = await recalculateOffCycleDraft(
        trx,
        each.offCycle,
        await listOffCycleSchedulesIn(trx, each.offCycle),
      );
      if (reviewed.draft?.outOfDate) {
        outOfDate.push({ kind: "off-cycle", offCycle: each.offCycle });
      }
    }
    if (outOfDate.length > 0) {
      return { ok: false, failure: "outOfDate", outOfDate };
    }

    const approvedAt = new Date();
    const approved: Approved[] = [];
    for (const { key, draft, versions } of drafts) {
      const [latest] = versions;
      const live = latest?.state === "live" ? latest : undefined;
      if (live) {
        await trx
          .updateTable("schedules")
          .set({ state: "superseded" })
          .where("id", "=", live.id)
          .execute();
      }
      const number = (latest?.number ?? 0) + 1;
      await trx
        .updateTable("schedules")
        .set({ state: "live", number, approvedAt, approvedBy: author })
        .where("id", "=", draft.id)
        .execute();
      await addScheduleChange(trx, {
        key,
        kind: "approved",
        by: author,
        before: live ? live.dates : null,
        after: draft.dates,
        numbers: { before: live?.number, after: number },
      });
      approved.push({
        first: key.kind === "cycle" ? key.first : undefined,
        number,
      });
    }
    if (publisher) {
      for (const schedule of await liveScheduleRecords(trx, {
        ids: drafts.map(({ draft }) => draft.id),
      })) {
        await addToOutbox(trx, scheduleEventOf("approved", author, schedule));
      }
    }
    return { ok: true, value: approved };
  });
}

/** Why nothing was discarded: as for approving, but any period will do. */
export type DiscardRefusal = PayGroupLockRefusal | "changed";

export type DiscardSchedulesResult = Result<
  { first: string | undefined }[],
  DiscardRefusal
>;

/**
 * Discards the Pay group `payGroupId`'s Drafts `draftIds`, by `author`,
 * together in one transaction, once it holds the Pay group's row lock,
 * each with a `discarded` Change, "Discarded". Nothing is discarded if
 * the Pay group is unknown, it or its Legal Entity is Archived, or any id
 * isn't one of its Drafts now. The discarded, by Cycle and period, then
 * by Off-cycle.
 */
export async function discardSchedules(
  db: Kysely<DB>,
  author: Author,
  payGroupId: string,
  draftIds: readonly string[],
): Promise<DiscardSchedulesResult> {
  if (!ulid.test(payGroupId)) return { ok: false, failure: "notFound" };
  return inTransaction(db, async (trx) => {
    const chosen = await chosenDrafts(trx, payGroupId, draftIds);
    if (!chosen.ok) return chosen;
    await discardDrafts(
      trx,
      author,
      chosen.value.map(({ key, draft }) => ({ key, ...draft })),
      discardReasons.discarded,
    );
    return {
      ok: true,
      value: chosen.value.map(({ key }) => ({
        first: key.kind === "cycle" ? key.first : undefined,
      })),
    };
  });
}
