// Fixing a Leave year when it ends (ADR 0073): the System makes a
// Carry-over for each Worker's Leave year that ended and each Type that
// counts, by the rule and Allowance of their Effective Policy that day,
// and the year's Floating Holidays where their Holidays float into it
// (ADR 0078), with its "added" Change by System. The job's handler, the Isolation
// script and the seed all make them by `makeCarryOvers`.
import { newId, SYSTEM } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import { addChange } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { balancesOf, entitlementOf } from "../lib/balances.ts";
import { carriedOf, type CarryOver } from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import {
  effectivePolicy,
  type EffectivePolicy,
} from "../lib/effective-policy.ts";
import { floatingHolidaysCount, floatingOf } from "../lib/floating-holidays.ts";
import { leaveYearBounds, leaveYearOn } from "../lib/leave-year.ts";
import { byCounting } from "../lib/policies.ts";
import { readAdjustments } from "./entitlements.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import { createPoliciesData } from "./policies.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";

/** The kind of record a Carry-over's History is of (ADR 0027). */
export const carryOverRecord = "carry-over";

/**
 * What the Carry-over job reads Policies and Time off with: making and
 * reminding Carry-overs announces nothing through it (a reminder goes
 * through the outbox).
 */
export const announcesNothing: Publisher<TimeEvent> = {
  publish: () =>
    Promise.reject(new Error("The Carry-over job announces nothing here")),
};

/**
 * Runs `step` on each of `items` in order, each in its own transaction on
 * `db`, resolving to the sum of what they resolve to. One's failure is
 * logged with `failure(item)` and the rest carry on; then, if any failed,
 * it rejects with `summary(failed, done)`, so that the run shows.
 */
export async function eachApart<T>(
  db: Kysely<DB>,
  items: readonly T[],
  step: (trx: Transaction<DB>, item: T) => Promise<number>,
  words: {
    failure: (item: T) => string;
    summary: (failed: number, done: number) => string;
  },
): Promise<number> {
  let done = 0;
  let failed = 0;
  for (const item of items) {
    try {
      done += await db.transaction().execute((trx) => step(trx, item));
    } catch (error) {
      console.error(words.failure(item), error);
      failed += 1;
    }
  }
  if (failed > 0) throw new Error(words.summary(failed, done));
  return done;
}

/** The columns a Carry-over is read with. */
const carryOverColumns = [
  "id",
  "workerId",
  "typeId",
  "yearFirstDay",
  "yearLastDay",
  "anchor",
  "cap",
  "expiryMonths",
  "deficitCarries",
  "allowance",
  "floatingHolidays",
  "leftOver",
  "days",
] as const;

/** A Carry-over's row, as `carryOverColumns` reads it. */
interface CarryOverRow {
  id: string;
  workerId: string;
  typeId: string;
  yearFirstDay: string;
  yearLastDay: string;
  anchor: string;
  cap: string | null;
  expiryMonths: number | null;
  deficitCarries: boolean;
  allowance: string;
  floatingHolidays: number | null;
  leftOver: string;
  days: string;
}

/** A Carry-over, with whose it is, from its row. */
const carryOverOf = (row: CarryOverRow): CarryOver & { workerId: string } => ({
  id: row.id,
  workerId: row.workerId,
  typeId: row.typeId,
  yearFirstDay: row.yearFirstDay,
  yearLastDay: row.yearLastDay,
  anchor: row.anchor,
  rule: {
    cap: row.cap === null ? null : Number(row.cap),
    expiryMonths: row.expiryMonths,
    deficitCarries: row.deficitCarries,
    // Carry-overs don't store their protecting Types yet (ADR 0085).
    protectedBy: [],
  },
  allowance: Number(row.allowance),
  ...floatingHolidaysOf(row),
  leftOver: Number(row.leftOver),
  days: Number(row.days),
});

/**
 * A Carry-over's Floating Holidays, from its row: none where it holds
 * null, its Type's Holidays Fixed or it was made before they could float.
 */
const floatingHolidaysOf = ({
  floatingHolidays,
}: Pick<CarryOverRow, "floatingHolidays">) =>
  floatingHolidays === null ? {} : { floatingHolidays };

/**
 * Every Carry-over of the Workers with `workerIds` on `db`, of every Type
 * and Leave year, oldest Leave year first: what their Entitlements add,
 * and what a closed Leave year reads its Allowance from.
 */
export async function readCarryOvers(
  db: Kysely<DB>,
  workerIds: readonly string[],
): Promise<(CarryOver & { workerId: string })[]> {
  if (workerIds.length === 0) return [];
  const rows = await db
    .selectFrom("carryOvers")
    .select(carryOverColumns)
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("anchor")
    .orderBy("typeId")
    .execute();
  return rows.map(carryOverOf);
}

/** A Worker in use, as making their Carry-overs reads them. */
interface ClosingWorker {
  id: string;
  country: string;
  accountId: string | null;
  accountArchived: boolean;
  startDate: string;
  leavingDate: string | null;
}

/**
 * Makes the missing Carry-overs on `today`: for each Worker in use, of
 * their most recently ended Leave year by their Effective Policy today,
 * provided it ended on or after go-live and they're employed on its
 * anchor, the first day of the next, one for every Type that counts in
 * that Policy, even when nothing carries. Each holds the year's bounds,
 * its anchor, the rule and Allowance of the Policy, the year's Floating
 * Holidays where the Policy floats them into its Type, what was left (the
 * year's Balance, Requested Leave counted as used) and the days carried
 * (`carriedOf`). It only ever adds one that's missing, never changing
 * one there is, so running it again changes nothing. Each Worker's are
 * made in their own transaction under their lock (ADR 0067), each with
 * its "added" Change by System; none is announced. Resolves to how many
 * it made. A Worker's failure is logged and the rest carry on; then it
 * rejects, saying how many Workers' failed, so that the run shows.
 */
export async function makeCarryOvers(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const policies = createPoliciesData(db, SYSTEM, announcesNothing);
  const [{ goLive }, inUse, types, workers] = await Promise.all([
    db.selectFrom("carryOverGoLive").select("goLive").executeTakeFirstOrThrow(),
    policies.policiesInUse(),
    policies.listTypes(),
    db
      .selectFrom("workerCopies")
      .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
      .select((eb) => [
        "workerCopies.id",
        "workerCopies.country",
        "workerCopies.accountId",
        "workerCopies.startDate",
        "workerCopies.leavingDate",
        eb.fn
          .coalesce("accountCopies.archived", eb.val(false))
          .as("accountArchived"),
      ])
      .where("workerCopies.archived", "=", false)
      .orderBy("workerCopies.id")
      .execute(),
  ]);
  const due: {
    worker: ClosingWorker;
    policy: EffectivePolicy;
    year: number;
  }[] = [];
  for (const worker of workers) {
    const policy = effectivePolicy({
      policies: inUse,
      types,
      worker,
      accountArchived: worker.accountArchived,
    });
    const year = leaveYearOn(policy.leaveYear, today) - 1;
    const bounds = leaveYearBounds(policy.leaveYear, year);
    const anchor = addDays(bounds.end, 1);
    if (bounds.end < goLive) continue;
    if (worker.startDate > anchor) continue;
    if (worker.leavingDate !== null && worker.leavingDate < anchor) continue;
    const carrying = policy.types.filter(({ settings }) =>
      byCounting(settings.counting, {
        none: () => false,
        leaveYear: () => true,
        arrival: () => false,
      }),
    );
    const there = await db
      .selectFrom("carryOvers")
      .select("typeId")
      .where("workerId", "=", worker.id)
      .where("anchor", "=", anchor)
      .execute();
    const has = new Set(there.map(({ typeId }) => typeId));
    if (carrying.every(({ type }) => has.has(type.id))) continue;
    due.push({ worker, policy, year });
  }
  return eachApart(
    db,
    due,
    (trx, { worker, policy, year }) =>
      makeWorkerCarryOvers(trx, worker, policy, year, today),
    {
      failure: ({ worker }) =>
        `Couldn't make the Carry-overs of Worker ${worker.id}`,
      summary: (failed, made) =>
        `Couldn't make the Carry-overs of ${failed} Worker${failed === 1 ? "" : "s"}, after making ${made} for the rest: the next run makes them.`,
    },
  );
}

/**
 * Makes the Worker's missing Carry-overs out of their Leave year starting
 * in `year`, by `policy`, in `trx` under their lock: resolves to how many.
 */
async function makeWorkerCarryOvers(
  trx: Transaction<DB>,
  worker: ClosingWorker,
  policy: EffectivePolicy,
  year: number,
  today: string,
): Promise<number> {
  await lockWorker(trx, worker.id);
  const bounds = leaveYearBounds(policy.leaveYear, year);
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const [days, adjustments, carryOvers, held] = await Promise.all([
    reads.standingDays(worker.id, bounds.start, bounds.end, today),
    readAdjustments(trx, [worker.id]),
    readCarryOvers(trx, [worker.id]),
    readHeldHolidays(trx, [worker.id]),
  ]);
  const holidays = held.get(worker.id);
  const balances = balancesOf({
    leaveYear: policy.leaveYear,
    types: policy.types,
    year,
    startDate: worker.startDate,
    leavingDate: worker.leavingDate,
    days,
    today,
    adjustments,
    carryOvers,
    floatingInto: holidays && floatingOf(policy, holidays),
  });
  let made = 0;
  for (const { type, settings } of policy.types) {
    const balance = balances.find((balance) => balance.type.id === type.id);
    const counting = byCounting(settings.counting, {
      none: () => undefined,
      leaveYear: (perYear) => perYear,
      arrival: () => undefined,
    });
    if (!balance || !counting) continue;
    const rule = counting.carryOver;
    const row = await trx
      .insertInto("carryOvers")
      .values({
        id: newId(),
        workerId: worker.id,
        typeId: type.id,
        yearFirstDay: bounds.start,
        yearLastDay: bounds.end,
        anchor: addDays(bounds.end, 1),
        cap: rule.cap,
        expiryMonths: rule.expiryMonths,
        deficitCarries: rule.deficitCarries,
        allowance: counting.allowance,
        floatingHolidays: balance.entitlement.floatingHolidays ?? null,
        leftOver: balance.left,
        days: carriedOf(balance.left, rule),
      })
      .onConflict((oc) =>
        oc.columns(["workerId", "typeId", "anchor"]).doNothing(),
      )
      .returning([...carryOverColumns, "version"])
      .executeTakeFirst();
    if (!row) continue;
    await addChange(trx, {
      record: carryOverRecord,
      kind: "added",
      by: SYSTEM,
      before: null,
      after: changeFieldsOf(row),
    });
    made += 1;
  }
  return made;
}

/** A Carry-over's fields as its History holds them. */
const changeFieldsOf = (row: CarryOverRow & { version: number }) => ({
  id: row.id,
  version: row.version,
  workerId: row.workerId,
  typeId: row.typeId,
  yearFirstDay: row.yearFirstDay,
  yearLastDay: row.yearLastDay,
  anchor: row.anchor,
  cap: row.cap === null ? null : Number(row.cap),
  expiryMonths: row.expiryMonths,
  deficitCarries: row.deficitCarries,
  allowance: Number(row.allowance),
  ...floatingHolidaysOf(row),
  leftOver: Number(row.leftOver),
  days: Number(row.days),
});

/**
 * The causes System gives for fixing a Carry-over again, as its Changes'
 * `reason`: a fixed list, worded for the History (ADR 0073).
 */
export const carryOverCauses = {
  timeOffChanged: "Time off in the year changed",
  startDateChanged: "Start date changed",
  leavingDateChanged: "Leaving date changed",
  carryOverChanged: "Carry-over into the year changed",
} as const;

/** A cause System gives for fixing a Carry-over again. */
export type CarryOverCause =
  (typeof carryOverCauses)[keyof typeof carryOverCauses];

/**
 * Fixes again, in `trx`, the Carry-overs of the Worker with `workerId`
 * whose closed Leave year overlaps `from` to `to`, inclusive, because of
 * `cause`, then on down the chain: a later one whose Leave year the days
 * carried of a fixed one count in, for "Carry-over into the year changed",
 * until nothing changes. Each is fixed by its stored bounds, Allowance,
 * Floating Holidays and rule, never today's Policy, the Allowance pro-rated
 * by the Worker's Start date and Leaving date as their Copy holds them now.
 * For a changed Start date or Leaving date, one whose Floating Holidays
 * were stored Floating counts them again, between the dates as they are
 * now, from the Holidays the Copies hold now (ADR 0078). What was left
 * is its year's Balance (Requested Leave counted as used, Open Absence
 * counted to `today`, the Lapse of what was carried into it taken off), and
 * the days carried its carry sum, or nothing when the Worker is no longer
 * employed on its anchor day. One whose
 * figures change sets `fixed_at` and adds an Edited Change by System, with
 * the cause as its reason; one that comes out the same is left alone.
 * Nothing is announced. Call it in the write's transaction, under the
 * Worker's lock (`lockWorker`). Resolves to how many it changed.
 */
export async function fixCarryOversAgain(
  trx: Transaction<DB>,
  {
    workerId,
    from,
    to,
    cause,
    today,
  }: {
    workerId: string;
    from: string;
    to: string;
    cause: CarryOverCause;
    today: string;
  },
): Promise<number> {
  const rows = await trx
    .selectFrom("carryOvers")
    .select([...carryOverColumns, "version"])
    .where("workerId", "=", workerId)
    .orderBy("anchor")
    .orderBy("typeId")
    .execute();
  const touched = (row: CarryOverRow) =>
    row.yearFirstDay <= to && row.yearLastDay >= from;
  if (!rows.some(touched)) return 0;
  const employment = await trx
    .selectFrom("workerCopies")
    .select(["startDate", "leavingDate"])
    .where("id", "=", workerId)
    .executeTakeFirst();
  if (!employment) return 0;
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const [days, adjustments] = await Promise.all([
    reads.standingDays(
      workerId,
      rows.map(({ yearFirstDay }) => yearFirstDay).sort()[0]!,
      rows
        .map(({ yearLastDay }) => yearLastDay)
        .sort()
        .at(-1)!,
      today,
    ),
    readAdjustments(trx, [workerId]),
  ]);
  const carryOvers = rows.map(carryOverOf);
  const recounting =
    cause === carryOverCauses.startDateChanged ||
    cause === carryOverCauses.leavingDateChanged;
  const holidays = recounting
    ? (await readHeldHolidays(trx, [workerId])).get(workerId)
    : undefined;
  const changedIds = new Set<string>();
  let fixed = 0;
  for (const [index, row] of rows.entries()) {
    const was = carryOvers[index]!;
    const bounds = { start: was.yearFirstDay, end: was.yearLastDay };
    const ofType = carryOvers.filter(({ typeId }) => typeId === was.typeId);
    const carriedIn = ofType.some(
      (other) =>
        changedIds.has(other.id) &&
        other.anchor >= bounds.start &&
        other.anchor <= bounds.end,
    );
    const why = touched(row)
      ? cause
      : carriedIn
        ? carryOverCauses.carryOverChanged
        : undefined;
    if (why === undefined) continue;
    // Counted again only for the dates that bound them, and only where
    // they were stored Floating.
    const floatingHolidays =
      why === cause && recounting && was.floatingHolidays !== undefined
        ? holidays
          ? floatingHolidaysCount(holidays, bounds, employment)
          : 0
        : was.floatingHolidays;
    const fixing = {
      ...was,
      ...(floatingHolidays === undefined ? {} : { floatingHolidays }),
    };
    const inYear = days.filter(
      (day) =>
        day.typeId === was.typeId &&
        day.date >= bounds.start &&
        day.date <= bounds.end,
    );
    // Less the Lapse of what was carried into it, as `balancesOf` counts
    // it when the Carry-over is first made.
    const entitlement = entitlementOf({
      allowance: was.allowance,
      bounds,
      employment,
      adjustments: adjustments.filter(({ typeId }) => typeId === was.typeId),
      carryOvers: ofType.map((carryOver) =>
        carryOver.id === was.id ? fixing : carryOver,
      ),
      use: { days: inYear, today },
    });
    const used = inYear.reduce((total, { amount }) => total + amount, 0);
    const leftOver = entitlement.days - used;
    // A Worker no longer employed on the anchor day carries nothing.
    const employedOnAnchor =
      employment.startDate <= was.anchor &&
      (employment.leavingDate === null || employment.leavingDate >= was.anchor);
    const carried = employedOnAnchor ? carriedOf(leftOver, was.rule) : 0;
    if (
      leftOver === was.leftOver &&
      carried === was.days &&
      floatingHolidays === was.floatingHolidays
    ) {
      continue;
    }
    const after = await trx
      .updateTable("carryOvers")
      .set({
        floatingHolidays: floatingHolidays ?? null,
        leftOver,
        days: carried,
        fixedAt: sql<Date>`now()`,
        version: sql<number>`version + 1`,
      })
      .where("id", "=", was.id)
      .returning([...carryOverColumns, "version"])
      .executeTakeFirstOrThrow();
    await addChange(trx, {
      record: carryOverRecord,
      kind: "edited",
      by: SYSTEM,
      reason: why,
      before: changeFieldsOf(row),
      after: changeFieldsOf(after),
    });
    carryOvers[index] = carryOverOf(after);
    if (carried !== was.days) changedIds.add(was.id);
    fixed += 1;
  }
  return fixed;
}
