/**
 * What a proposed change to a Worker's Working patterns would do, before
 * an Approver saves it: worked out by making the change and its Recount
 * in a transaction that is always rolled back, so it's the same rule as
 * saving, and nothing is kept. Saving works it out again.
 */
import { newId, type Result, SYSTEM } from "@poc/db";
import { unitOf } from "./counted-in.server.ts";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { leaveYearsBetween } from "../lib/leave-year.ts";
import type { PatternEffect } from "../lib/pattern-effect.ts";
import {
  countsAsItsType,
  standingState,
  standingStates,
} from "../lib/time-off.ts";
import { announcesNothing } from "./carry-overs.server.ts";
import { workingPatternsOf } from "./held-patterns.server.ts";
import { leaveYearFigures } from "./leave-year-figures.server.ts";
import { writeOpenAbsence } from "./open-absence.server.ts";
import { recountPatternSpan } from "./recount.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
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
  const timesheet = createTimesheetData(trx, SYSTEM, announcesNothing);
  const [{ timeOff, lastDay }, missing] = await Promise.all([
    totalsOf(trx, workerId, today),
    timesheet.missingDays(workerId, now),
  ]);
  const figures = await leaveYearFigures(trx, [workerId], {
    today,
    years: ({ leaveYears }) => leaveYearsBetween(leaveYears, from, lastDay),
  });
  const years = figures.get(workerId)?.years ?? [];
  const balances = years.flatMap((figured) =>
    figured.balances.map((balance) => ({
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
    })),
  );
  return { balances, timeOff, missing };
}

/**
 * The total counted of each of the Worker's Standing Time off, by first day,
 * and the last day one that counts as its Type does counts, or `today` if
 * that's later (`lastDay`): the last a Balance may hold.
 */
async function totalsOf(trx: Transaction<DB>, workerId: string, today: string) {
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
      (eb) => eb.fn.max("timeOffDays.date").as("lastCounted"),
    ])
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "in", standingStates)
    .groupBy(["timeOff.id", "types.name"])
    .orderBy("timeOff.firstDay")
    .orderBy("timeOff.id")
    .execute();
  const lastDay = rows
    .filter(countsAsItsType)
    .reduce(
      (last, { lastCounted }) =>
        lastCounted !== null && lastCounted > last ? lastCounted : last,
      today,
    );
  const timeOff = await Promise.all(
    rows.map(
      async ({
        id,
        typeName,
        firstDay,
        lastDay,
        state,
        typeId,
        arrivalId,
        occasionId,
        days,
        minutes,
      }) => ({
        id,
        typeName,
        firstDay,
        lastDay,
        state: standingState(state),
        unit: await unitOf(trx, {
          workerId,
          arrivalId,
          occasionId,
          typeId,
          firstDay,
        }),
        total: { days: Number(days), minutes: Number(minutes) },
      }),
    ),
  );
  return { timeOff, lastDay };
}
