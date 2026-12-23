// A Live Schedule becomes a Pay run: `receive` (`receive.server.ts`) hands
// it Entities' `Schedule approved` and `Schedule announced`, alike.
import { newId, SYSTEM } from "@poc/db";
import type { ScheduleEvent, ScheduleRecord } from "@poc/events";
import { addChange } from "@poc/history";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CycleKind } from "../lib/pay-runs.ts";
import {
  milestoneFields,
  payRunFields,
  payRunMilestoneRecord,
  payRunRecord,
} from "./pay-run-history.server.ts";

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

/**
 * Makes the Pay run of the Live Schedule an Event carries, in one
 * transaction, when Track holds none for its schedule key: its Pay group's
 * and Pay period's for a Regular cycle, its Supplementary cycle's and Pay
 * period's for a Supplementary cycle, or its Off-cycle's. The Pay run
 * gets an id of Track's own, holds the Schedule's id, version number, Pay
 * period and Pay date, and its Milestones come in order, each Pending,
 * none skipped for a date already past. Its History, and each Milestone's,
 * starts with an `added` Change by System.
 *
 * It names its Pay group, Supplementary cycle and Off-cycle by Entities'
 * ids, with no foreign key to a Copy, so a Schedule that arrives before
 * them still lands. A Schedule Track already holds, delivered again, or
 * any other Schedule of a schedule key it holds a Pay run for, changes
 * nothing.
 */
export async function receiveSchedule(
  db: Kysely<DB>,
  event: ScheduleEvent,
): Promise<void> {
  const { schedule } = event.detail;
  await db.transaction().execute(async (trx) => {
    // `on conflict do nothing` with no target: a duplicate `schedule_id`
    // and a schedule key already held alike insert nothing.
    const payRun = await trx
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
    if (!payRun) return;
    await addChange(trx, {
      record: payRunRecord,
      kind: "added",
      by: SYSTEM,
      before: null,
      after: payRunFields(payRun),
    });

    const ordered = [...schedule.milestones].sort(
      (a, b) => a.position - b.position,
    );
    if (ordered.length === 0) return;
    const milestones = await trx
      .insertInto("payRunMilestones")
      .values(
        ordered.map((milestone) => ({
          id: newId(),
          payRunId: payRun.id,
          position: milestone.position,
          name: milestone.name,
          side: milestone.side,
          role: milestone.role,
          plannedDate: milestone.plannedDate,
        })),
      )
      .returningAll()
      .execute();
    for (const milestone of milestones) {
      await addChange(trx, {
        record: payRunMilestoneRecord,
        kind: "added",
        by: SYSTEM,
        before: null,
        after: milestoneFields(milestone),
      });
    }
  });
}
