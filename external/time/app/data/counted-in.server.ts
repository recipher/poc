/**
 * What each date of Time off counts in, its Unit and Day count: what its
 * Arrival or Occasion fixed, else what its Worker's Effective Policy says
 * today, but in a Leave year closed, or ended when its Type last switched
 * (`counted_until`), what that counted in. Per Rolling period, always as
 * today's Policy says (ADR 0103).
 */
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  comparesWith,
  type CountedInRun,
  type CountedIn,
  columnsCountedIn,
  type CountedInByDate,
  type DayCountColumns,
  dayCountField,
} from "../lib/day-counts.ts";
import { addDays, beginning } from "../lib/days.ts";
import {
  stackCountedIn,
  countsRollingIn,
  type PolicyLayer,
  stackOf,
  type StackWorker,
} from "../lib/effective-policy.ts";
import {
  type LeaveYearUnit,
  leaveYearUnits,
  unitOfYear,
} from "../lib/policies.ts";
import { countsAsItsType } from "../lib/time-off.ts";
import { countsEveryDay, type Unit } from "../lib/unit-facts.ts";
import { policyWorkerColumns } from "./effective-policies.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";

/** The Arrival or Occasion Time off is for, each `null` for none. */
interface ArrivalOrOccasion {
  arrivalId: string | null;
  occasionId: string | null;
}

/**
 * What the days of the Worker with `workerId`'s Time off with `arrivalId`,
 * `occasionId` and `typeId` count in, read on `on`: the unit its Arrival
 * fixed for the Type, or its Occasion fixed, else the unit their Effective
 * Policy counts the Type in (`readFirstDayCountedIn`).
 */
export async function unitOf(
  on: Kysely<DB>,
  {
    workerId,
    arrivalId,
    occasionId,
    typeId,
    firstDay,
  }: PlainTimeOff & ArrivalOrOccasion,
): Promise<Unit> {
  if (occasionId !== null) {
    const { unit } = await on
      .selectFrom("occasions")
      .select("unit")
      .where("id", "=", occasionId)
      .executeTakeFirstOrThrow();
    return unit;
  }
  if (arrivalId === null) {
    return (await readFirstDayCountedIn(on, { workerId, typeId, firstDay }))
      .unit;
  }
  const row = await on
    .selectFrom("arrivalTypes")
    .select("unit")
    .where("arrivalId", "=", arrivalId)
    .where("typeId", "=", typeId)
    .executeTakeFirst();
  return row?.unit ?? "days";
}

/** Time off for no Arrival or Occasion, as what it counts in is asked. */
export interface PlainTimeOff {
  workerId: string;
  typeId: string;
  firstDay: string;
}

/**
 * What `timeOff` counts in, read on `on`: the unit and Day count its
 * Worker's Effective Policy counts its Type by today, or where it starts in a
 * closed Leave year, those that closed by (`unitOfYear`). Days where the Policy doesn't
 * offer the Type, or Time holds no Copy of the Worker.
 */
export async function readFirstDayCountedIn(
  on: Kysely<DB>,
  timeOff: PlainTimeOff,
): Promise<CountedIn> {
  return (await readDatesCountedIn(on, timeOff))(timeOff.firstDay);
}

/**
 * What each date of `timeOff` counts in: as `readFirstDayCountedIn`, but by the
 * Leave year the date is in, as Time off may run from a closed one into one
 * counted otherwise since.
 */
export async function readDatesCountedIn(
  on: Kysely<DB>,
  timeOff: Pick<PlainTimeOff, "workerId" | "typeId">,
): Promise<(date: string) => CountedIn> {
  const timeOffCountedIn = policiesCountedIn(
    await readPoliciesInUse(on),
    await readCountedYears(on, [timeOff.workerId]),
  );
  return (date) => timeOffCountedIn(timeOff, date);
}

/**
 * What each date of `timeOff`, already entered, counts in under its Worker's
 * lock: for an Arrival or an Occasion, `fixed`, what that fixed for good.
 */
export async function readEnteredCountedIn(
  trx: Transaction<DB>,
  timeOff: Pick<PlainTimeOff, "workerId" | "typeId"> & ArrivalOrOccasion,
  fixed: CountedIn,
): Promise<CountedInByDate> {
  return countsAsItsType(timeOff) ? readDatesCountedIn(trx, timeOff) : fixed;
}

/** What a Worker's days of a Type counted in, up to and on `lastDay`. */
export type CountedUntil = {
  workerId: string;
  typeId: string;
  lastDay: string;
  unit: LeaveYearUnit;
} & DayCountColumns;

/** Workers, with the Leave years closed for them, as `readCountedYears` reads them. */
export interface CountedYears {
  workers: readonly (StackWorker & { id: string })[];
  closed: readonly ({
    workerId: string;
    typeId: string;
    yearFirstDay: string;
    yearLastDay: string;
    unit: LeaveYearUnit;
  } & DayCountColumns)[];
  /**
   * What their ended Leave years counted in when their Type switched, closed
   * by a Carry-over or not, oldest first: each to its last day, from the day
   * after the one before it (`countingAgain`).
   */
  until: readonly CountedUntil[];
}

/** What Time off for no Arrival or Occasion counts in on `date`. */
export type TimeOffCountedIn = (
  timeOff: Pick<PlainTimeOff, "workerId" | "typeId">,
  date: string,
) => CountedIn;

/** Each of `workerIds`, with every Leave year ended or closed for them, by Type. */
export async function readCountedYears(
  on: Kysely<DB>,
  workerIds: readonly string[],
): Promise<CountedYears> {
  const ids = [...new Set(workerIds)];
  const workers = await on
    .selectFrom("workerCopies")
    .leftJoin("accountCopies", "accountCopies.id", "workerCopies.accountId")
    .select((eb) => ["workerCopies.id", ...policyWorkerColumns(eb)])
    .where("workerCopies.id", "=", sql<string>`any(${ids}::text[])`)
    .execute();
  const closed = await on
    .selectFrom("carryOvers")
    .select([
      "workerId",
      "typeId",
      "yearFirstDay",
      "yearLastDay",
      "unit",
      "dayCount",
      "restDay",
    ])
    .where("workerId", "=", sql<string>`any(${ids}::text[])`)
    .execute();
  const until = await on
    .selectFrom("countedUntil")
    .select(["workerId", "typeId", "lastDay", "unit", "dayCount", "restDay"])
    .where("workerId", "=", sql<string>`any(${ids}::text[])`)
    .orderBy("lastDay")
    .execute();
  return { workers, closed, until };
}

/**
 * What the Time off of `years`' Workers counts in on each date by `policies`,
 * those in use: as each one's own stack of them says, or in a Leave year
 * closed for its Type, as that closed, or else in one that had ended when the
 * Type last switched, as it counted until then. Per Rolling period, which today's
 * Policy judges whatever Leave year it holds (ADR 0103), always as their
 * stack says.
 */
export function policiesCountedIn(
  policies: readonly PolicyLayer[],
  { workers, closed, until }: CountedYears,
): TimeOffCountedIn {
  const stacks = new Map(
    workers.map((worker) => [worker.id, stackOf(policies, worker)]),
  );
  return ({ workerId, typeId }, date) => {
    const stack = stacks.get(workerId) ?? [];
    const now = stackCountedIn(stack, typeId);
    if (countsRollingIn(stack, typeId)) return now;
    const year =
      closed.find(
        (year) =>
          year.workerId === workerId &&
          year.typeId === typeId &&
          year.yearFirstDay <= date &&
          year.yearLastDay >= date,
      ) ??
      until.find(
        (ended) =>
          ended.workerId === workerId &&
          ended.typeId === typeId &&
          ended.lastDay >= date,
      );
    if (!year) return now;
    return columnsCountedIn({
      ...year,
      unit: unitOfYear<Unit>(now.unit, year.unit),
    });
  };
}

/**
 * What the days of the Worker with `workerId` count in by date, for no
 * Arrival or Occasion, as `readDatesCountedIn` says: by Type, its runs of dates,
 * oldest first, for a page to look a date up in (`runsCountedIn`). Only of a Type
 * that hasn't always counted in what it does today.
 */
export async function readCountedRuns(
  on: Kysely<DB>,
  workerId: string,
): Promise<ReadonlyMap<string, readonly CountedInRun[]>> {
  const years = await readCountedYears(on, [workerId]);
  const starts = new Map<string, Set<string>>();
  const startsAt = (typeId: string, ...dates: string[]) =>
    starts.set(
      typeId,
      new Set([...(starts.get(typeId) ?? [beginning]), ...dates]),
    );
  for (const { typeId, yearFirstDay, yearLastDay } of years.closed) {
    startsAt(typeId, yearFirstDay, addDays(yearLastDay, 1));
  }
  for (const { typeId, lastDay } of years.until) {
    startsAt(typeId, addDays(lastDay, 1));
  }
  if (starts.size === 0) return new Map();
  const timeOffCountedIn = policiesCountedIn(
    await readPoliciesInUse(on),
    years,
  );
  return new Map(
    [...starts].flatMap(([typeId, dates]) => {
      const runs = [...dates]
        .sort()
        .map((from) => ({
          from,
          ...timeOffCountedIn({ workerId, typeId }, from),
        }))
        .filter((run, at, all) => at === 0 || !comparesWith(run, all[at - 1]!));
      return runs.length > 1 ? [[typeId, runs] as const] : [];
    }),
  );
}

/**
 * What a piece of Time off is read in, in hours too: calendar days, with
 * their Day count, or Working days; or what a `date` of it is, its first day
 * unless said.
 */
export type WorkersCountedIn = (
  timeOff: PlainTimeOff,
  date?: string,
) => CountedIn & { unit: "days" | "calendarDays" };

/**
 * Whether each of `workerIds`' Time off for no Arrival or Occasion counts
 * in calendar days or in Working days, as `readFirstDayCountedIn` says, read on `on`
 * in one query while nothing is in calendar days.
 */
export async function readWorkersCountedIn(
  on: Kysely<DB>,
  workerIds: readonly string[],
): Promise<WorkersCountedIn> {
  const inCalendarDays = leaveYearUnits.filter(countsEveryDay);
  const { some } = await on
    .selectNoFrom((eb) =>
      eb
        .or([
          eb.exists(
            eb
              .selectFrom("policyTypes")
              .select("typeId")
              .where("unit", "in", inCalendarDays)
              // One of these has a unit of its own, for its own Time off.
              .where("windowOpensWeeks", "is", null)
              .where("occasionGives", "is", null)
              .where("occasionByCase", "=", false),
          ),
          eb.exists(
            eb
              .selectFrom("carryOvers")
              .select("id")
              .where("unit", "in", inCalendarDays),
          ),
          eb.exists(
            eb
              .selectFrom("countedUntil")
              .select("typeId")
              .where("unit", "in", inCalendarDays),
          ),
        ])
        .as("some"),
    )
    .executeTakeFirstOrThrow();
  if (!some) return () => ({ unit: "days" });
  const timeOffCountedIn = policiesCountedIn(
    await readPoliciesInUse(on),
    await readCountedYears(on, workerIds),
  );
  return (timeOff, date = timeOff.firstDay) => {
    const { unit, dayCount } = timeOffCountedIn(timeOff, date);
    return countsEveryDay(unit)
      ? { unit: "calendarDays", ...dayCountField(dayCount) }
      : { unit: "days" };
  };
}
