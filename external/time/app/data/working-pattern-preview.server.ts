/**
 * What a proposed change to a Worker's Working patterns would do, before
 * an Approver saves it: worked out by making the change and its Recount
 * in a transaction that is always rolled back, so it's the same rule as
 * saving, and nothing is kept. Saving works it out again.
 */
import { newId, type Result, SYSTEM } from "@poc/db";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { pausingTimeOff } from "../lib/accrual.ts";
import { balancesOf } from "../lib/balances.ts";
import { proRateByOf } from "../lib/effective-policy.ts";
import { floatingOf } from "../lib/floating-holidays.ts";
import { leaveYearHolding, leaveYearsBetween } from "../lib/leave-year.ts";
import type { PatternEffect } from "../lib/pattern-effect.ts";
import { standingState, standingStates } from "../lib/time-off.ts";
import { announcesNothing } from "./carry-overs.server.ts";
import { readCarryOvers } from "./held-carry-overs.server.ts";
import { readAdjustments } from "./held-adjustments.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import { readPatterns, workingPatternsOf } from "./held-patterns.server.ts";
import { writeOpenAbsence } from "./open-absence.server.ts";
import { recountPatternSpan } from "./recount.server.ts";
import { lockWorker, unitOf } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { createTimesheetData } from "./timesheet.server.ts";
import {
  type NewWorkingPattern,
  nextDate,
  problemOf,
  type WorkingPatternEdit,
  type WorkingPatternFailure,
} from "./working-patterns.server.ts";

/** A change to a Worker's patterns an Approver proposes, not yet saved. */
export type ProposedPatternChange =
  | ({ intent: "add" } & NewWorkingPattern)
  | ({ intent: "edit" } & WorkingPatternEdit)
  | { intent: "remove"; id: string; workerId: string };

/** What a change would do, or why saving it would be refused. */
export type PatternEffectResult = Result<PatternEffect, WorkingPatternFailure>;

/** Carries the result out of the transaction it rolls back. */
class RolledBack extends Error {
  readonly result: PatternEffectResult;
  constructor(result: PatternEffectResult) {
    super("Rolled back: a preview saves nothing");
    this.result = result;
  }
}

/**
 * What `change` would do on `today`, at `now`, as saving it would: under
 * the Worker's lock, their Open Absence written up to `today`, the change
 * made and its span Recounted, the figures read before and after, and all
 * of it rolled back. Refused as saving it would be.
 */
export async function previewPatternChange(
  db: Kysely<DB>,
  change: ProposedPatternChange,
  today: string,
  now = new Date(),
): Promise<PatternEffectResult> {
  try {
    await db.transaction().execute(async (trx) => {
      throw new RolledBack(await effectOf(trx, change, today, now));
    });
  } catch (error) {
    if (error instanceof RolledBack) return error.result;
    throw error;
  }
  throw new Error("A preview always rolls back");
}

/** `change`'s effect, made in `trx`, which the caller rolls back. */
async function effectOf(
  trx: Transaction<DB>,
  change: ProposedPatternChange,
  today: string,
  now: Date,
): Promise<PatternEffectResult> {
  const { workerId } = change;
  await lockWorker(trx, workerId);
  const worker = await trx
    .selectFrom("workerCopies")
    .select(["startDate", "archived"])
    .where("id", "=", workerId)
    .executeTakeFirst();
  if (!worker) return { ok: false, failure: "workerNotFound" };
  if (worker.archived) return { ok: false, failure: "workerArchived" };
  await writeOpenAbsence(trx, workerId, today);
  const patterns = await workingPatternsOf(trx, workerId);

  // The span saving would Recount, and the change to the rows.
  let span: { from: string; to: string | null };
  let write: () => Promise<unknown>;
  if (change.intent === "add") {
    const refused = problemOf(change, worker.startDate, patterns);
    if (refused) return refused;
    span = { from: change.from, to: nextDate(patterns, change.from) };
    write = () =>
      trx
        .insertInto("workingPatterns")
        .values({
          id: newId(),
          workerId,
          fromDate: change.from,
          weeks: change.weeks,
          minutes: change.minutes,
          createdBy: SYSTEM,
          updatedBy: SYSTEM,
        })
        .execute();
  } else {
    const held = patterns.find(({ id }) => id === change.id);
    if (!held) return { ok: false, failure: "notFound" };
    const others = patterns.filter(({ id }) => id !== change.id);
    if (change.intent === "edit") {
      const refused = problemOf(change, worker.startDate, others);
      if (refused) return refused;
      const [earlier, later] = [held.from, change.from].sort() as [
        string,
        string,
      ];
      span = { from: earlier, to: nextDate(others, later) };
      write = () =>
        trx
          .updateTable("workingPatterns")
          .set({
            fromDate: change.from,
            weeks: change.weeks,
            minutes: change.minutes,
          })
          .where("id", "=", change.id)
          .execute();
    } else {
      span = { from: held.from, to: nextDate(others, held.from) };
      write = () =>
        trx.deleteFrom("workingPatterns").where("id", "=", change.id).execute();
    }
  }

  const before = await figuresOf(trx, workerId, span.from, today, now);
  await write();
  await recountPatternSpan(trx, { workerId, ...span, today });
  const after = await figuresOf(trx, workerId, span.from, today, now);

  const same = (a: object, b: object) =>
    JSON.stringify(a) === JSON.stringify(b);
  return {
    ok: true,
    value: {
      from: span.from,
      daysGone: span.from < today,
      balances: after.balances.flatMap(({ key, figures, ...balance }) => {
        const was = before.balances.find((held) => held.key === key);
        if (!was || same(was.figures, figures)) return [];
        return [{ ...balance, before: was.figures, after: figures }];
      }),
      timeOff: after.timeOff.flatMap(({ total, ...timeOff }) => {
        const was = before.timeOff.find(({ id }) => id === timeOff.id);
        if (!was || same(was.total, total)) return [];
        return [{ ...timeOff, before: was.total, after: total }];
      }),
      newlyMissing: after.missing.filter(
        (date) => !before.missing.includes(date),
      ),
      noLongerMissing: before.missing.filter(
        (date) => !after.missing.includes(date),
      ),
    },
  };
}

/**
 * The Worker's figures a change from `from` may move, as they stand in
 * `trx`: their Balances in each Leave year from the one `from` falls in
 * to the last their Standing days reach or today's, the totals of their
 * Standing Time off, and their Missing days at `now`.
 */
async function figuresOf(
  trx: Transaction<DB>,
  workerId: string,
  from: string,
  today: string,
  now: Date,
) {
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const timesheet = createTimesheetData(trx, SYSTEM, announcesNothing);
  const [found, adjustments, carryOvers, held, patterns, totals, missing] =
    await Promise.all([
      reads.workerPolicy(workerId),
      readAdjustments(trx, [workerId]),
      readCarryOvers(trx, [workerId]),
      readHeldHolidays(trx, [workerId]),
      readPatterns(trx, [workerId]),
      totalsOf(trx, workerId),
      timesheet.missingDays(workerId, now),
    ]);
  if (!found) return { balances: [], timeOff: totals, missing };
  const { worker, policy, leaveYears } = found;
  const { bounds: first } = leaveYearHolding(leaveYears, from);
  const days = await reads.standingDays(
    workerId,
    // The whole Leave year `from` falls in: its Balance counts all of it.
    first.start,
    "9999-12-31",
    today,
  );
  const years = leaveYearsBetween(
    leaveYears,
    from,
    days.reduce((last, { date }) => (date > last ? date : last), today),
  );
  const end = years.at(-1)?.bounds.end ?? first.end;
  const holidays = held.get(workerId);
  const floatingInto = holidays && floatingOf(policy, holidays);
  // What pauses a Type's Accrual in those years (ADR 0097), a closed
  // one's by the list its Carry-over stored.
  const pausing = await pausingTimeOff(
    policy,
    { start: first.start, end },
    (from, to) => reads.standingTimeOff(workerId, from, to),
    carryOvers,
  );
  const balances = [];
  for (const leaveYear of years) {
    for (const balance of balancesOf({
      leaveYear,
      types: policy.types,
      startDate: worker.startDate,
      serviceDate: worker.serviceDate,
      leavingDate: worker.leavingDate,
      days,
      pausing,
      today,
      adjustments,
      carryOvers,
      floatingInto,
      standardDay: policy.standardDay.minutes,
      ...(holidays
        ? proRateByOf(policy, { workingWeek: holidays.workingWeek, patterns })
        : { patterns }),
    })) {
      balances.push({
        key: `${balance.type.id} ${balance.bounds.start}`,
        typeId: balance.type.id,
        typeName: balance.type.name,
        unit: balance.unit,
        bounds: balance.bounds,
        figures: {
          entitlement: balance.entitlement.days,
          takenAndBooked: balance.taken + balance.booked + balance.awaiting,
          left: balance.left,
        },
      });
    }
  }
  return { balances, timeOff: totals, missing };
}

/** The total counted of each of the Worker's Standing Time off, by first day. */
async function totalsOf(trx: Transaction<DB>, workerId: string) {
  const rows = await trx
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .leftJoin("timeOffDays", "timeOffDays.timeOffId", "timeOff.id")
    .select([
      "timeOff.id",
      "timeOff.typeId",
      "timeOff.arrivalId",
      "timeOff.occasionId",
      "types.name as typeName",
      "timeOff.firstDay",
      "timeOff.lastDay",
      "timeOff.state",
      sql<string>`coalesce(sum(time_off_days.amount), 0)`.as("days"),
      sql<string>`coalesce(sum(time_off_days.minutes), 0)`.as("minutes"),
    ])
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "in", standingStates)
    .groupBy(["timeOff.id", "types.name"])
    .orderBy("timeOff.firstDay")
    .orderBy("timeOff.id")
    .execute();
  return Promise.all(
    rows.map(
      async ({
        days,
        minutes,
        state,
        typeId,
        arrivalId,
        occasionId,
        ...timeOff
      }) => ({
        ...timeOff,
        state: standingState(state),
        unit: await unitOf(trx, {
          workerId,
          arrivalId,
          occasionId,
          typeId,
        }),
        total: { days: Number(days), minutes: Number(minutes) },
      }),
    ),
  );
}
