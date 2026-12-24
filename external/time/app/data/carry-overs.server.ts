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
import { balancesOf, entitlementOf, proRatedRule } from "../lib/balances.ts";
import {
  type CarryOver,
  carryOverRecord,
  isTierPart,
  ruleEnding,
  type CarryOverPart,
  partsTotalOf,
  partsTotalOfCarryOver,
} from "../lib/carry-overs.ts";
import { pausingTimeOff, waitingPeriodYoursFrom } from "../lib/accrual.ts";
import { addDays } from "../lib/days.ts";
import { type EffectivePolicy, proRateByOf } from "../lib/effective-policy.ts";
import { floatingHolidaysCount, floatingOf } from "../lib/floating-holidays.ts";
import {
  type LeaveYearBounds,
  leaveYearsEnded,
  leaveYearsOf,
  type WorkerLeaveYear,
} from "../lib/leave-year.ts";
import {
  type AverageDayOn,
  averageWorkingDays,
} from "../lib/average-working-day.ts";
import { byCounting, type Type, waitingPeriodIn } from "../lib/policies.ts";
import { fillCarryOver } from "../lib/protected-days.ts";
import { allowanceBySteps } from "../lib/steps.ts";
import { standardDayMinutes } from "../lib/working-days.ts";
import { readAdjustments } from "./entitlements.server.ts";
import { readCountingSince } from "./counting-since.server.ts";
import { readHeldHolidays } from "./held-holidays.server.ts";
import { readPatterns } from "./held-patterns.server.ts";
import {
  coveredBy,
  coveringOf,
  passingOf,
  readParts,
  sameParts,
  writeParts,
} from "./protected-days.server.ts";
import { readCarryOverSteps, stepColumns } from "./step-columns.server.ts";
import type { RedrawnCarryOvers } from "./redrawn-carry-overs.server.ts";
import { readTierParts, writeTierParts } from "./tier-parts.server.ts";
import { readExtensions } from "./carry-over-extensions.server.ts";
import {
  allowanceOf,
  carryOverColumns,
  carryOverOf,
  type CarryOverRow,
  changeFieldsOf,
  closedStepsColumns,
  closedStepsOf,
  columnsOf,
  cutFromOf,
  monthsAfterStartOf,
  partOf,
} from "./carry-over-rows.server.ts";
import { calendarFor, lockWorker } from "./time-off-core.server.ts";
import { createTimeOffReads } from "./time-off-reads.server.ts";
import { workersWithPolicies } from "./workers-in-use.server.ts";
import {
  waitingPeriodColumns,
  waitingPeriodFrom,
} from "./waiting-period-columns.server.ts";
import { dayInUnit } from "../lib/units.ts";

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
  const ids = rows.map(({ id }) => id);
  const [parts, tierParts, extensions, steps] = await Promise.all([
    readParts(db, ids),
    readTierParts(db, ids),
    readExtensions(db, ids),
    readCarryOverSteps(db, idsWithSteps(rows)),
  ]);
  return rows.map((row) =>
    carryOverOf(
      row,
      parts.get(row.id),
      tierParts.get(row.id)!,
      extensions.get(row.id),
      steps.get(row.id),
    ),
  );
}

/** A Leave year a Type closed, as its Carry-over holds it. */
interface ClosedYear {
  typeId: string;
  yearFirstDay: string;
  yearLastDay: string;
  cutFrom?: LeaveYearBounds;
  monthsAfterStart?: number;
}

/**
 * The closed Leave years of the Workers with `workerIds` on `db`, by
 * Worker, one a Type closed each, oldest first: what `leaveYearsOf` takes,
 * where their Carry-overs aren't read whole.
 */
export async function readClosedYears(
  db: Kysely<DB>,
  workerIds: readonly string[],
): Promise<Map<string, ClosedYear[]>> {
  if (workerIds.length === 0) return new Map();
  const rows = await db
    .selectFrom("carryOvers")
    .select([
      "workerId",
      "typeId",
      "yearFirstDay",
      "yearLastDay",
      "cutFromFirstDay",
      "cutFromLastDay",
      "monthsAfterStart",
    ])
    .where("workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .orderBy("anchor")
    .execute();
  const closed = new Map<string, ClosedYear[]>();
  for (const row of rows) {
    const { workerId, typeId, yearFirstDay, yearLastDay } = row;
    closed.set(workerId, [
      ...(closed.get(workerId) ?? []),
      {
        typeId,
        yearFirstDay,
        yearLastDay,
        ...cutFromOf(row),
        ...monthsAfterStartOf(row),
      },
    ]);
  }
  return closed;
}

/** The ids of the Carry-overs in `rows` that closed by Steps, to read them for. */
const idsWithSteps = (rows: readonly CarryOverRow[]) =>
  rows.flatMap(({ id, stepsCountFrom }) =>
    stepsCountFrom === null ? [] : [id],
  );

/**
 * The Standard day of the Worker with `workerId`, as their Effective
 * Policy sets it on `today`, and their average working day on each date,
 * by it and their Working patterns.
 */
export async function averageDaysOf(
  on: Kysely<DB>,
  workerId: string,
  today: string,
): Promise<{ standardDay: number; averageOn: AverageDayOn }> {
  const calendar = await calendarFor(on, workerId, today, today);
  const standardDay = calendar?.standardDay ?? standardDayMinutes;
  return {
    standardDay,
    averageOn: averageWorkingDays(calendar?.patterns ?? [], standardDay),
  };
}

/** A Worker in use, as making their Carry-overs reads them. */
interface ClosingWorker {
  id: string;
  country: string;
  accountId: string | null;
  accountArchived: boolean;
  startDate: string;
  /** The day their Length of service counts from, if before the Start date. */
  serviceDate: string | null;
  leavingDate: string | null;
}

/** One of a Worker's Leave years to close, and the Types to close it for. */
interface YearToClose {
  leaveYear: WorkerLeaveYear;
  typeIds: Set<string>;
}

/**
 * Makes the missing Carry-overs on `today`: for each Worker in use, of
 * every Leave year that has ended since their last Carry-over, oldest
 * first, so that each brings forward what the one before carried
 * (ADR 0106), by their Effective Policy today. Each Type goes by its own
 * last Carry-over, or the Worker's last of any Type where it has none; a
 * Worker with none at all has only their last ended Leave year closed.
 * One cut down to start the day after the last closed one also holds the
 * twelve months it was cut from, and carries all that's left, or any
 * deficit, whatever the Policy's Tiers say (`ruleEnding`).
 * A year is closed only where it ended on or after go-live and on or after
 * the day the Type began counting per Leave year for that Worker
 * (ADR 0073, amended), and they're employed on its anchor, the first day
 * of the next. There's one for every Type that counts in that Policy, even
 * when nothing carries. Each holds the year's bounds, its anchor, the rule and Waiting period of the Policy, the Allowance it
 * gives the year, with the Type's own and its Steps where it has any, the
 * Types pausing its Accrual where it's on monthly Accrual, the year's Floating
 * Holidays where the Policy floats them into its Type, what was left (the
 * year's Balance, Requested Leave counted as used, the days they paused
 * taken off and rounded up, as a closed year's are) and the days carried
 * (`carriedOf`). It only ever adds one that's missing, never changing
 * one there is, so running it again changes nothing. Each Worker's are
 * made in one transaction of their own under their lock (ADR 0067), all
 * their years or none, each with its "added" Change by System; none is announced. Resolves to how many
 * it made. A Worker's failure is logged and the rest carry on; then it
 * rejects, saying how many Workers' failed, so that the run shows.
 */
export async function makeCarryOvers(
  db: Kysely<DB>,
  today: string,
): Promise<number> {
  const [{ goLive }, { workers, types }, countingSinceOf] = await Promise.all([
    db.selectFrom("carryOverGoLive").select("goLive").executeTakeFirstOrThrow(),
    workersWithPolicies(db, today, { includingLeft: true }),
    readCountingSince(db),
  ]);
  const closedYears = await readClosedYears(
    db,
    workers.map(({ id }) => id),
  );
  const yearsOf = (
    worker: ClosingWorker,
    policy: EffectivePolicy,
    closed: readonly ClosedYear[] = [],
  ) => yearsToClose({ worker, policy, closed, goLive, countingSinceOf, today });
  const due = workers.flatMap(({ policy, ...worker }) =>
    yearsOf(worker, policy, closedYears.get(worker.id)).length > 0
      ? [{ worker, policy }]
      : [],
  );
  return eachApart(
    db,
    due,
    async (trx, { worker: found, policy }) => {
      await lockWorker(trx, found.id);
      // Again, now it's locked: a corrected Start date may have redrawn
      // their Leave years since, and one closed by the old would overlap.
      const worker = {
        ...found,
        ...(await trx
          .selectFrom("workerCopies")
          .select(["startDate", "serviceDate", "leavingDate"])
          .where("id", "=", found.id)
          .executeTakeFirstOrThrow()),
      };
      const closed = await readClosedYears(trx, [worker.id]);
      const years = yearsOf(worker, policy, closed.get(worker.id));
      let made = 0;
      // In turn: each reads the Carry-over the one before it made.
      for (const year of years) {
        made += await makeWorkerCarryOvers(
          trx,
          worker,
          policy,
          year,
          today,
          types,
        );
      }
      return made;
    },
    {
      failure: ({ worker }) =>
        `Couldn't make the Carry-overs of Worker ${worker.id}`,
      summary: (failed, made) =>
        `Couldn't make the Carry-overs of ${failed} Worker${failed === 1 ? "" : "s"}, after making ${made} for the rest: the next run makes them.`,
    },
  );
}

/**
 * The Leave years of `worker` to close on `today`, oldest first, each with
 * the Types to close it for, as `makeCarryOvers` says, given the years
 * each Type has `closed`.
 */
function yearsToClose({
  worker,
  policy,
  closed,
  goLive,
  countingSinceOf,
  today,
}: {
  worker: ClosingWorker;
  policy: EffectivePolicy;
  closed: readonly ClosedYear[];
  goLive: string;
  countingSinceOf: Awaited<ReturnType<typeof readCountingSince>>;
  today: string;
}): YearToClose[] {
  const leaveYears = leaveYearsOf({
    leaveYear: policy.leaveYear,
    startDate: worker.startDate,
    carryOvers: closed,
  });
  const lastOf = new Map<string, LeaveYearBounds>(
    closed.map(({ typeId, yearFirstDay: start, yearLastDay: end }) => [
      typeId,
      { start, end },
    ]),
  );
  const employedOn = (day: string) =>
    worker.startDate <= day &&
    (worker.leavingDate === null || worker.leavingDate >= day);
  const toClose = new Map<string, YearToClose>();
  for (const { type, settings, from } of policy.types) {
    if (settings.counting.per !== "leaveYear") continue;
    const since = countingSinceOf(worker, type.id, from);
    for (const leaveYear of leaveYearsEnded(
      leaveYears,
      today,
      lastOf.get(type.id),
    )) {
      const { start, end } = leaveYear.bounds;
      if (end < goLive || (since !== null && end < since)) continue;
      if (!employedOn(addDays(end, 1))) continue;
      const year = toClose.get(start) ?? { leaveYear, typeIds: new Set() };
      year.typeIds.add(type.id);
      toClose.set(start, year);
    }
  }
  return [...toClose.values()].sort((a, b) =>
    a.leaveYear.bounds.start < b.leaveYear.bounds.start ? -1 : 1,
  );
}

/**
 * Makes the Worker's missing Carry-overs out of `leaveYear`, one of their
 * Leave years, of the Types with `typeIds`, by `policy`, in `trx`, already
 * under their lock: resolves to how many.
 */
async function makeWorkerCarryOvers(
  trx: Transaction<DB>,
  worker: ClosingWorker,
  policy: EffectivePolicy,
  { leaveYear, typeIds }: YearToClose,
  today: string,
  types: readonly Pick<Type, "id" | "name">[],
): Promise<number> {
  const { bounds, cutFrom } = leaveYear;
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const [days, occasionDays, adjustments, carryOvers, held, patterns] =
    await Promise.all([
      reads.standingDays(worker.id, bounds.start, bounds.end, today),
      reads.occasionDays(worker.id, bounds.start, bounds.end, today),
      readAdjustments(trx, [worker.id]),
      readCarryOvers(trx, [worker.id]),
      readHeldHolidays(trx, [worker.id]),
      readPatterns(trx, [worker.id]),
    ]);
  // What pauses a Type's Accrual in the year (ADR 0097).
  const pausing = await pausingTimeOff(policy, bounds, (from, to) =>
    reads.standingTimeOff(worker.id, from, to),
  );
  const holidays = held.get(worker.id);
  const floatingInto = holidays && floatingOf(policy, holidays);
  const balances = balancesOf({
    leaveYear,
    types: policy.types,
    startDate: worker.startDate,
    serviceDate: worker.serviceDate,
    leavingDate: worker.leavingDate,
    days,
    pausing,
    closes: true,
    today,
    adjustments,
    carryOvers,
    floatingInto,
    standardDay: policy.standardDay.minutes,
    ...(holidays
      ? proRateByOf(policy, { workingWeek: holidays.workingWeek, patterns })
      : { patterns }),
  });
  const protectorIds = [
    ...new Set(
      policy.types.flatMap(({ settings }) =>
        byCounting(settings.counting, {
          none: () => [],
          leaveYear: ({ carryOver }) =>
            carryOver.protectedBy.map(({ typeId }) => typeId),
          rolling: () => [],
          occasion: () => [],
          arrival: () => [],
        }),
      ),
    ),
  ];
  const covered = await coveredBy(trx, {
    workerId: worker.id,
    bounds,
    typeIds: protectorIds,
    days,
    occasionDays,
  });
  const nameOf = (typeId: string) =>
    types.find(({ id }) => id === typeId)?.name ?? typeId;
  let made = 0;
  for (const { type, settings } of policy.types) {
    if (!typeIds.has(type.id)) continue;
    const balance = balances.find((balance) => balance.type.id === type.id);
    const counting = byCounting(settings.counting, {
      none: () => undefined,
      leaveYear: (perYear) => perYear,
      rolling: () => undefined,
      occasion: () => undefined,
      arrival: () => undefined,
    });
    if (!balance || !counting) continue;
    const rule = ruleEnding(counting.carryOver, cutFrom);
    const anchor = addDays(bounds.end, 1);
    // Its caps pro-rated by the year's whole pro-rating figure, as its
    // Allowance was (ADR 0088); the rule stored whole beside them.
    const proRated = proRatedRule(rule, balance.entitlement, balance.unit);
    const filled = fillCarryOver({
      left: balance.left,
      rule: proRated,
      anchor,
      employed: true,
      passing: passingOf(
        balance.entitlement.carryOvers ?? [],
        balance.entitlement,
        leaveYear,
      ),
      protectors: coveringOf(rule.protectedBy, nameOf, covered, balance.unit),
    });
    const { parts: filledParts, second } = tiersApart(filled.parts);
    const closedSteps = counting.steps && {
      ownAllowance: counting.allowance,
      ...counting.steps,
    };
    const row = await trx
      .insertInto("carryOvers")
      .values({
        id: newId(),
        workerId: worker.id,
        typeId: type.id,
        yearFirstDay: bounds.start,
        yearLastDay: bounds.end,
        anchor,
        cutFromFirstDay: cutFrom?.start ?? null,
        cutFromLastDay: cutFrom?.end ?? null,
        monthsAfterStart: leaveYear.monthsAfterStart ?? null,
        // What it goes back to, if it's ever redrawn whole (ADR 0104).
        wholeRule: cutFrom ? JSON.stringify(counting.carryOver) : null,
        deficitCarries: rule.deficitCarries,
        capsProRatedPartYear: true,
        // Its Policy's, whether or not it reached into the year (ADR 0098).
        ...waitingPeriodColumns(waitingPeriodIn(counting.waitingPeriod)),
        // Only on monthly Accrual, the one way a Type is paused (ADR 0097).
        pausedBy:
          counting.accrual === "monthly" ? [...(counting.pausedBy ?? [])] : [],
        // A count of Holidays, in either unit.
        floatingHolidays:
          balance.unit === "hours" && floatingInto?.typeId === type.id
            ? floatingHolidaysCount(floatingInto.held, bounds, worker)
            : (balance.entitlement.floatingHolidays ?? null),
        unit: balance.unit,
        ...closedStepsColumns(balance.unit, closedSteps),
        ...columnsOf(balance.unit, {
          // The one its Steps gave the year, where it has any (ADR 0105).
          allowance: balance.entitlement.allowance,
          leftOver: balance.left,
          deficit: Math.min(filled.days, 0),
          protectedDays: partsTotalOf(filledParts),
        }),
      })
      .onConflict((oc) =>
        oc.columns(["workerId", "typeId", "anchor"]).doNothing(),
      )
      .returning([...carryOverColumns, "version"])
      .executeTakeFirst();
    if (!row) continue;
    const stepRows = stepColumns(closedSteps?.list ?? [], balance.unit);
    if (stepRows.length > 0) {
      await trx
        .insertInto("carryOverSteps")
        .values(stepRows.map((step) => ({ carryOverId: row.id, ...step })))
        .execute();
    }
    const parts = await writeParts(trx, row, balance.unit, filledParts);
    const tierParts = await writeTierParts(trx, row.id, {
      unit: balance.unit,
      rule,
      proRated,
      anchor,
      days: filled.days,
      second,
    });
    await addChange(trx, {
      record: carryOverRecord,
      kind: "added",
      by: SYSTEM,
      before: null,
      after: changeFieldsOf(row, parts, tierParts, stepRows),
    });
    made += 1;
  }
  return made;
}

/**
 * `parts` as filled, apart from a second Tier's, and the days that kept:
 * stored in its own Tier part, not with the Protected days.
 */
const tiersApart = (parts: readonly CarryOverPart[]) => ({
  parts: parts.filter((part) => !isTierPart(part)),
  second: partsTotalOf(parts.filter(isTierPart)),
});

/**
 * The causes System gives for fixing a Carry-over again, as its Changes'
 * `reason`: a fixed list, worded for the History (ADR 0073).
 */
export const carryOverCauses = {
  timeOffChanged: "Time off in the year changed",
  startDateChanged: "Start date changed",
  serviceDateChanged: "Service date changed",
  leavingDateChanged: "Leaving date changed",
  carryOverChanged: "Carry-over into the year changed",
  workingPatternChanged: "Working pattern changed",
} as const;

/** A cause System gives for fixing a Carry-over again. */
export type CarryOverCause =
  (typeof carryOverCauses)[keyof typeof carryOverCauses];

/**
 * Fixes again, in `trx`, the Carry-overs of the Worker with `workerId`
 * whose closed Leave year overlaps `from` to `to`, inclusive, or, where
 * its stored Waiting period ends after the year, the days to its end,
 * because of `cause`; for a changed Start date or Leaving date, also each
 * whose stored Steps now give its year another Allowance, whenever it was
 * (ADR 0105), which it's then fixed by, and for a changed Service date,
 * only those; then on down the chain: a later one whose Leave year the days
 * carried of a fixed one count in, for "Carry-over into the year changed",
 * until nothing changes. Each is fixed by its stored bounds, the twelve
 * months they were cut from where they were, Allowance,
 * Waiting period, Paused by list, Floating Holidays and rule, never
 * today's Policy, its year cut by the days its year's Standing Time off of
 * a Type on that list pauses now, the Allowance pro-rated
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
 * Given what a corrected Start date has `redrawn` (`redrawCarryOvers`),
 * every one from the first it touched is fixed again too, one it wrote
 * always with its Change, from its dates and days before the redraw, an
 * Added one where the redraw added it (ADR 0104).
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
    redrawn,
  }: {
    workerId: string;
    today: string;
    redrawn?: RedrawnCarryOvers | undefined;
  } & (
    | {
        from: string;
        to: string;
        cause: Exclude<
          CarryOverCause,
          typeof carryOverCauses.serviceDateChanged
        >;
      }
    // It changes only which Step a year has, so there are no days to give.
    | {
        from?: undefined;
        to?: undefined;
        cause: typeof carryOverCauses.serviceDateChanged;
      }
  ),
): Promise<number> {
  const rows = await trx
    .selectFrom("carryOvers")
    .select([...carryOverColumns, "version", "capsProRatedPartYear"])
    .where("workerId", "=", workerId)
    .orderBy("anchor")
    .orderBy("typeId")
    .execute();
  const employment = await trx
    .selectFrom("workerCopies")
    .select(["startDate", "serviceDate", "leavingDate"])
    .where("id", "=", workerId)
    .executeTakeFirst();
  if (!employment) return 0;
  // A closed year reaches on to the end of the Waiting period it was fixed
  // by, where that's later: a Leaving date before then cuts it short, so
  // none of the year's Allowance is the Worker's (ADR 0098).
  const reachOf = (row: CarryOverRow) => {
    const waitingPeriod = waitingPeriodFrom(row);
    const waitedTo =
      waitingPeriod &&
      addDays(waitingPeriodYoursFrom(employment.startDate, waitingPeriod), -1);
    return waitedTo && waitedTo > row.yearLastDay ? waitedTo : row.yearLastDay;
  };
  const overlapping = (row: CarryOverRow) =>
    from !== undefined && row.yearFirstDay <= to && reachOf(row) >= from;
  const recounting =
    cause === carryOverCauses.startDateChanged ||
    cause === carryOverCauses.serviceDateChanged ||
    cause === carryOverCauses.leavingDateChanged;
  const steps = await readCarryOverSteps(trx, idsWithSteps(rows));
  // The Allowance its stored Steps give the year by the dates as they are
  // now, where they give it another.
  const allowanceAgain = (row: CarryOverRow) => {
    const closed = recounting && closedStepsOf(row, steps.get(row.id));
    if (!closed) return undefined;
    const { allowance } = allowanceBySteps({
      allowance: closed.ownAllowance,
      steps: closed,
      bounds: { start: row.yearFirstDay, end: row.yearLastDay },
      employment,
    });
    return allowance === allowanceOf(row) ? undefined : allowance;
  };
  const touched = (row: CarryOverRow) =>
    overlapping(row) || allowanceAgain(row) !== undefined;
  if (!redrawn && !rows.some(touched)) return 0;
  const reads = createTimeOffReads(trx, SYSTEM, announcesNothing);
  const first = rows.map(({ yearFirstDay }) => yearFirstDay).sort()[0]!;
  const last = rows
    .map(({ yearLastDay }) => yearLastDay)
    .sort()
    .at(-1)!;
  const [
    days,
    occasionDays,
    adjustments,
    held,
    found,
    { standardDay, averageOn },
  ] = await Promise.all([
    reads.standingDays(workerId, first, last, today),
    reads.occasionDays(workerId, first, last, today),
    readAdjustments(trx, [workerId]),
    readHeldHolidays(trx, [workerId]),
    reads.workerPolicy(workerId),
    averageDaysOf(trx, workerId, today),
  ]);
  // What pauses a closed year's Accrual, read only where one stored a
  // Paused by list (ADR 0097, ADR 0098).
  const pausing = rows.some(({ pausedBy }) => pausedBy.length > 0)
    ? await reads.standingTimeOff(workerId, first, last)
    : [];
  const ids = rows.map(({ id }) => id);
  const [stored, storedTiers, extensions] = await Promise.all([
    readParts(trx, ids),
    readTierParts(trx, ids),
    readExtensions(trx, ids),
  ]);
  // With their extensions, as read: days passing on keep their date.
  const carryOvers = rows.map((row) =>
    carryOverOf(
      row,
      stored.get(row.id),
      storedTiers.get(row.id)!,
      extensions.get(row.id),
      steps.get(row.id),
    ),
  );
  const holidays = held.get(workerId);
  // What each Type's Allowance is pro-rated by, as today's Policy says
  // (ADR 0069): its Working patterns and Full-time week, where it pro-rates.
  const proRateByFor = (typeId: string) => {
    const counting = found?.policy.types.find(({ type }) => type.id === typeId)
      ?.settings.counting;
    return found &&
      holidays &&
      counting?.per === "leaveYear" &&
      counting.proRate !== false
      ? proRateByOf(found.policy, holidays)
      : undefined;
  };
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
    const isRedrawn = redrawn?.before.has(row.id) ?? false;
    const why =
      touched(row) || isRedrawn
        ? cause
        : carriedIn || (redrawn && row.yearFirstDay >= redrawn.from)
          ? carryOverCauses.carryOverChanged
          : undefined;
    if (why === undefined) continue;
    // Counted again only for the dates that bound them, and only where
    // they were stored Floating.
    const floatingHolidays =
      (overlapping(row) || isRedrawn) &&
      recounting &&
      was.floatingHolidays !== undefined
        ? holidays
          ? floatingHolidaysCount(holidays, bounds, employment)
          : 0
        : was.floatingHolidays;
    const allowance = allowanceAgain(row) ?? was.allowance;
    const fixing = {
      ...was,
      allowance,
      ...(floatingHolidays === undefined ? {} : { floatingHolidays }),
    };
    // Fixed again in the unit it was fixed in, each day as that counts it.
    const unit = was.unit ?? "days";
    const inYear = days
      .filter(
        (day) =>
          day.typeId === was.typeId &&
          day.date >= bounds.start &&
          day.date <= bounds.end,
      )
      .map(dayInUnit(unit));
    // Less the Lapse of what was carried into it, as `balancesOf` counts
    // it when the Carry-over is first made.
    const proRateBy = proRateByFor(was.typeId);
    const entitlement = entitlementOf({
      allowance,
      // By the list it stored, as its closed year reads it.
      ...(was.pausedBy && { paused: { by: was.pausedBy, pieces: pausing } }),
      bounds,
      employment,
      adjustments: adjustments.filter(({ typeId }) => typeId === was.typeId),
      carryOvers: ofType.map((carryOver) =>
        carryOver.id === was.id ? fixing : carryOver,
      ),
      use: { days: inYear, today },
      unit,
      standardDay,
      averageOn,
      ...(proRateBy && { proRateBy }),
    });
    const used = inYear.reduce((total, { amount }) => total + amount, 0);
    const leftOver = entitlement.days - used;
    // A Worker no longer employed on the anchor day carries nothing.
    const employedOnAnchor =
      employment.startDate <= was.anchor &&
      (employment.leavingDate === null || employment.leavingDate >= was.anchor);
    // Filled again by its stored protecting Types, Working days inside
    // leave in weeks counted again only when Time off changed.
    const storedParts = stored.get(was.id) ?? [];
    const protectors = was.rule.protectedBy;
    const covered = await coveredBy(trx, {
      workerId,
      bounds,
      typeIds: protectors.map(({ typeId }) => typeId),
      days,
      occasionDays,
    });
    // Cut as when it was made: one made before ADR 0088 by its pattern
    // ratio alone.
    const proRated = proRatedRule(
      was.rule,
      entitlement,
      unit,
      row.capsProRatedPartYear,
    );
    const filled = fillCarryOver({
      left: leftOver,
      rule: proRated,
      anchor: was.anchor,
      employed: employedOnAnchor,
      passing: passingOf(entitlement.carryOvers ?? [], entitlement, {
        bounds,
        ...(was.cutFrom && { cutFrom: was.cutFrom }),
      }).filter(({ unused }) => unused > 0),
      protectors: coveringOf(
        protectors,
        (typeId) =>
          storedParts.find(({ protectorTypeId }) => protectorTypeId === typeId)
            ?.protectorName ?? typeId,
        covered,
        unit,
        why === carryOverCauses.timeOffChanged || isRedrawn
          ? undefined
          : (typeId) =>
              storedParts.find(
                (part) => !part.passing && part.protectorTypeId === typeId,
              )?.coveredInWeeks ?? 0,
      ),
    });
    const carried = filled.days;
    const { parts: filledParts, second } = tiersApart(filled.parts);
    const storedTier = storedTiers.get(was.id)!;
    const secondWas = storedTier.find(({ tier }) => tier === 2)?.days ?? 0;
    const partsChanged = !sameParts(filledParts, storedParts);
    if (
      !isRedrawn &&
      allowance === was.allowance &&
      leftOver === was.leftOver &&
      carried === was.days &&
      second === secondWas &&
      floatingHolidays === was.floatingHolidays &&
      !partsChanged
    ) {
      // Its caps as pro-rated may move though its days don't, as a
      // Working pattern changes: kept in step, which is no Change.
      if (
        storedTier.some(
          ({ tier, proRatedCap }) =>
            proRatedCap !== proRated.tiers[tier - 1]?.cap,
        )
      ) {
        await writeTierParts(trx, was.id, {
          unit,
          rule: was.rule,
          proRated,
          anchor: was.anchor,
          days: carried,
          second,
        });
      }
      continue;
    }
    const before = redrawn?.before.get(was.id);
    const added = before === null;
    const after = await trx
      .updateTable("carryOvers")
      .set({
        floatingHolidays: floatingHolidays ?? null,
        ...columnsOf(unit, {
          allowance,
          leftOver,
          deficit: Math.min(carried, 0),
          protectedDays: partsTotalOf(filledParts),
        }),
        ...(!added && {
          fixedAt: sql<Date>`now()`,
          version: sql<number>`version + 1`,
        }),
      })
      .where("id", "=", was.id)
      .returning([...carryOverColumns, "version"])
      .executeTakeFirstOrThrow();
    const parts = partsChanged
      ? await writeParts(trx, was, unit, filledParts, storedParts)
      : storedParts.map(partOf);
    const tierParts = await writeTierParts(trx, was.id, {
      unit,
      rule: was.rule,
      proRated,
      anchor: was.anchor,
      days: carried,
      second,
    });
    const stepRows = steps.get(was.id);
    await addChange(trx, {
      record: carryOverRecord,
      kind: added ? "added" : "edited",
      by: SYSTEM,
      reason: why,
      before:
        before === undefined
          ? changeFieldsOf(row, storedParts, storedTier, stepRows)
          : before,
      after: changeFieldsOf(after, parts, tierParts, stepRows),
    });
    carryOvers[index] = carryOverOf(
      after,
      parts,
      tierParts,
      extensions.get(was.id),
      stepRows,
    );
    if (
      isRedrawn ||
      carried !== was.days ||
      partsTotalOfCarryOver(was) !== partsTotalOf(parts) + second
    ) {
      changedIds.add(was.id);
    }
    fixed += 1;
  }
  return fixed;
}
