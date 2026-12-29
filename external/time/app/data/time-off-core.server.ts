/**
 * What every part of Time's Time off (`createTimeOffData`) shares: the
 * record as the pages show it, a written row and its Change and Event
 * fields, the calendar and the counted days, overlaps, and the Worker's
 * advisory lock.
 */
import { newId, type Author } from "@poc/db";
import {
  type TimeOffEvent,
  type TimeOffRecord,
  timeOffDetailTypes,
  timeSource,
} from "@poc/events";
import { recordAndAnnounce } from "@poc/events/server";
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  comparesWith,
  type CountedFrom,
  type CountedIn,
  countedInFrom,
  type CountsOn,
  type DayCount,
  type DayCountColumns,
  dayCountField,
  type StoredDayCount,
} from "../lib/day-counts.ts";
import { addDays, beginning, dayNumber, partsOf } from "../lib/days.ts";
import {
  countedInBy,
  countsRollingIn,
  type EffectivePolicy,
  type PolicyLayer,
  stackOf,
  type StackWorker,
} from "../lib/effective-policy.ts";
import {
  countsEveryDay,
  type Family,
  type LeaveYearUnit,
  leaveYearUnits,
  type Unit,
  unitOfYear,
  units,
} from "../lib/policies.ts";
import {
  type CountedDay,
  countsAsItsType,
  type OutsideEmployment,
  standingStates,
  type TimeOffSpan,
  type TimeOffState,
} from "../lib/time-off.ts";
import {
  workingCalendarOf,
  type WorkingCalendar,
} from "../lib/working-days.ts";
import { policyWorkerColumns } from "./effective-policies.server.ts";
import { readPoliciesInUse } from "./policies-in-use.server.ts";
import { createTimeData } from "./workers.server.ts";

/** Time off as the pages show it, with its Type's name and Family. */
export interface TimeOff {
  id: string;
  workerId: string;
  typeId: string;
  typeName: string;
  family: Family;
  state: TimeOffState;
  firstDay: string;
  /** Its last day, or `null` while it has no end date. */
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  /** The days it counts, in `unit`, or `null` while it has no end date. */
  days: number | null;
  /**
   * What its days count (ADR 0084): calendar days, for Time off for an
   * Arrival or an Occasion counted in weeks or calendar days, else Working days.
   */
  unit: Unit;
  /** Which days it counts, in calendar days: every day where missing. */
  dayCount?: DayCount;
  /** The Arrival it's for, which never changes, or `null` for none. */
  arrivalId: string | null;
  /**
   * The Occasion it's for, which never changes, or `null` for none. For the
   * Worker and their Approvers alone (ADR 0103).
   */
  occasionId: string | null;
}

/** The other Time off new Time off would share a half day with. */
export interface OverlappingTimeOff {
  id: string;
  typeName: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

/**
 * Days refused, for everyone, as they fall before the Worker's Start date
 * or after their Leaving date (`outsideEmployment`).
 */
export type OutsideEmploymentFailure =
  | { ok: false; failure: "beforeStartDate"; startDate: string }
  | { ok: false; failure: "afterLeavingDate"; leavingDate: string };

/**
 * Why Time off that counts nothing is refused: it has no Working days, or
 * its Day count leaves out every day of it, as `counts` has it.
 */
export const countsNothing = ({ unit }: CountedIn) =>
  ({
    ok: false,
    failure: countsEveryDay(unit) ? "noDaysCounted" : "noWorkingDays",
  }) as const;

/** A Worker as Time off's writes and pages need them. */
export interface TimeOffWorker {
  id: string;
  country: string;
  accountId: string | null;
  archived: boolean;
  /** Their first day employed, from which their Entitlements run. */
  startDate: string;
  /** The day their Length of service counts from, if before the Start date. */
  serviceDate: string | null;
  /** Their last day employed, if one is set: their Entitlements run to it. */
  leavingDate: string | null;
}

/**
 * How new Time off is entered: by its Worker, or, `recording`, by an
 * Approver for them, unbound by the Type's backdating limit, and Leave
 * needing approval Approved as recorded.
 */
export interface RecordingOptions {
  recording?: boolean;
}

/** A `time_off` row's columns, as a write gives them back. */
export const writtenColumns = [
  "id",
  "workerId",
  "typeId",
  "state",
  "firstDay",
  "lastDay",
  "startsAfternoon",
  "endsMorning",
  "version",
  "updatedAt",
  "updatedBy",
  "arrivalId",
  "occasionId",
] as const;

/** A `time_off` row as a write gives it back. */
export interface WrittenTimeOff {
  id: string;
  workerId: string;
  typeId: string;
  state: TimeOffState;
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
  version: number;
  updatedAt: Date;
  updatedBy: Author;
  arrivalId: string | null;
  occasionId: string | null;
}

/**
 * What the days of the Worker with `workerId`'s Time off with `arrivalId`,
 * `occasionId` and `typeId` count in, read on `on`: the unit its Arrival
 * fixed for the Type, or its Occasion fixed, else the unit their Effective
 * Policy counts the Type in (`policyCountedIn`).
 */
export async function unitOf(
  on: Kysely<DB>,
  {
    workerId,
    arrivalId,
    occasionId,
    typeId,
    firstDay,
  }: PlainTimeOff & {
    arrivalId: string | null;
    occasionId: string | null;
  },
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
    return (await policyCountedIn(on, { workerId, typeId, firstDay })).unit;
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
export async function policyCountedIn(
  on: Kysely<DB>,
  timeOff: PlainTimeOff,
): Promise<CountedIn> {
  return (await policyCountsOn(on, timeOff))(timeOff.firstDay);
}

/**
 * What each date of `timeOff` counts in: as `policyCountedIn`, but by the
 * Leave year the date is in, as Time off may run from a closed one into one
 * counted otherwise since.
 */
export async function policyCountsOn(
  on: Kysely<DB>,
  timeOff: Pick<PlainTimeOff, "workerId" | "typeId">,
): Promise<(date: string) => CountedIn> {
  const countedOn = countedOnBy(
    await readPoliciesInUse(on),
    await readCountedYears(on, [timeOff.workerId]),
  );
  return (date) => countedOn(timeOff, date);
}

/**
 * What each date of `timeOff`, already entered, counts in under its Worker's
 * lock: for an Arrival or an Occasion, `fixed`, what that fixed for good.
 */
export async function countsOf(
  trx: Transaction<DB>,
  timeOff: Pick<
    WrittenTimeOff,
    "workerId" | "typeId" | "arrivalId" | "occasionId"
  >,
  fixed: CountedIn,
): Promise<CountsOn> {
  return countsAsItsType(timeOff) ? policyCountsOn(trx, timeOff) : fixed;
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
export type CountedOn = (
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
export function countedOnBy(
  policies: readonly PolicyLayer[],
  { workers, closed, until }: CountedYears,
): CountedOn {
  const stacks = new Map(
    workers.map((worker) => [worker.id, stackOf(policies, worker)]),
  );
  return ({ workerId, typeId }, date) => {
    const stack = stacks.get(workerId) ?? [];
    const now = countedInBy(stack, typeId);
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
    return countedInFrom({
      ...year,
      unit: unitOfYear<Unit>(now.unit, year.unit),
    });
  };
}

/**
 * What the days of the Worker with `workerId` count in by date, for no
 * Arrival or Occasion, as `policyCountsOn` says: by Type, its runs of dates,
 * oldest first, for a page to look a date up in (`countsOnBy`). Only of a Type
 * that hasn't always counted in what it does today.
 */
export async function readCountedRuns(
  on: Kysely<DB>,
  workerId: string,
): Promise<ReadonlyMap<string, readonly CountedFrom[]>> {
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
  const countedOn = countedOnBy(await readPoliciesInUse(on), years);
  return new Map(
    [...starts].flatMap(([typeId, dates]) => {
      const runs = [...dates]
        .sort()
        .map((from) => ({ from, ...countedOn({ workerId, typeId }, from) }))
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
export type DaysCountedIn = (
  timeOff: PlainTimeOff,
  date?: string,
) => CountedIn & { unit: "days" | "calendarDays" };

/**
 * Whether each of `workerIds`' Time off for no Arrival or Occasion counts
 * in calendar days or in Working days, as `policyCountedIn` says, read on `on`
 * in one query while nothing is in calendar days.
 */
export async function daysCountedIn(
  on: Kysely<DB>,
  workerIds: readonly string[],
): Promise<DaysCountedIn> {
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
  const countedOn = countedOnBy(
    await readPoliciesInUse(on),
    await readCountedYears(on, workerIds),
  );
  return (timeOff, date = timeOff.firstDay) => {
    const { unit, dayCount } = countedOn(timeOff, date);
    return countsEveryDay(unit)
      ? { unit: "calendarDays", ...dayCountField(dayCount) }
      : { unit: "days" };
  };
}

/**
 * Time off as its Events carry it, whole, with the days it counts and
 * their minutes, both null while it's Open.
 */
export function timeOffRecordOf(
  row: WrittenTimeOff,
  days: number | null,
  minutes: number | null,
): TimeOffRecord {
  return {
    id: row.id,
    workerId: row.workerId,
    typeId: row.typeId,
    state: row.state,
    firstDay: row.firstDay,
    lastDay: row.lastDay,
    startsAfternoon: row.startsAfternoon,
    endsMorning: row.endsMorning,
    days,
    minutes,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
    updatedBy: row.updatedBy,
  };
}

/**
 * The fields Time off's Changes hold: Type, state, dates, Half days and
 * days, and, for leave for an Arrival, the Arrival and the unit its days
 * are in. For an Occasion, the unit alone: neither Time off's History nor
 * its Event, whose `before` comes from these, says which it's for.
 */
export const changeFields = (
  row: WrittenTimeOff,
  days: number | null,
  unit: Unit,
) => ({
  id: row.id,
  version: row.version,
  typeId: row.typeId,
  state: row.state,
  firstDay: row.firstDay,
  lastDay: row.lastDay,
  startsAfternoon: row.startsAfternoon,
  endsMorning: row.endsMorning,
  days,
  ...(row.arrivalId === null ? {} : { arrivalId: row.arrivalId, unit }),
  ...(row.occasionId === null ? {} : { unit }),
});

/** A written row's span, its dates and Half days. */
export const spanOf = ({
  firstDay,
  lastDay,
  startsAfternoon,
  endsMorning,
}: WrittenTimeOff) => ({ firstDay, lastDay, startsAfternoon, endsMorning });

/** The total of counted days. */
export const totalOf = (days: readonly { amount: number }[]) =>
  days.reduce((total, { amount }) => total + amount, 0);

/** The total of counted days' minutes. */
export const minutesOf = (days: readonly { minutes: number }[]) =>
  days.reduce((total, { minutes }) => total + minutes, 0);

/**
 * How the Worker's Effective Policy backdates the Type with `typeId`, or
 * `undefined` when it doesn't offer it any more.
 */
export const backdatingOf = (policy: EffectivePolicy, typeId: string) =>
  policy.types.find(({ type }) => type.id === typeId)?.settings.backdating;

/** `outsideEmployment`'s problem as a write's failure. */
export const outsideFailure = (
  outside: OutsideEmployment,
): OutsideEmploymentFailure =>
  outside.problem === "beforeStartDate"
    ? { ok: false, failure: "beforeStartDate", startDate: outside.startDate }
    : {
        ok: false,
        failure: "afterLeavingDate",
        leavingDate: outside.leavingDate,
      };

/** The exclusion constraint refusing Standing Time off that overlaps. */
export const noOverlap = "time_off_no_overlap";

/** The partial unique index refusing a second Open Absence. */
export const oneOpen = "time_off_open_key";

/** The half-day slot `firstDay` starts at, in its afternoon or not. */
export const firstSlotOf = (firstDay: string, startsAfternoon: boolean) =>
  dayNumber(firstDay) * 2 + (startsAfternoon ? 1 : 0);

/** The calendar years `from` to `to` touch. */
export function yearsTouching(from: string, to: string): number[] {
  const years = [];
  for (let year = partsOf(from).year; year <= partsOf(to).year; year++) {
    years.push(year);
  }
  return years;
}

/**
 * The Worker's Working days over the calendar years `from` to `to` touch,
 * read on `on`, or none when Time doesn't hold them.
 */
export async function calendarFor(
  on: Kysely<DB>,
  workerId: string,
  from: string,
  to: string,
): Promise<WorkingCalendar | undefined> {
  const input = await createTimeData(on).workingCalendarInput(
    workerId,
    yearsTouching(from, to),
  );
  return input && workingCalendarOf(input);
}

/** The counted days of the Time off with `id`, as numbers. */
export async function countedOf(
  on: Kysely<DB>,
  id: string,
): Promise<CountedDay[]> {
  return (
    await on
      .selectFrom("timeOffDays")
      .select(["date", "amount", "minutes"])
      .where("timeOffId", "=", id)
      .orderBy("date")
      .execute()
  ).map(({ date, amount, minutes }) => ({
    date,
    amount: Number(amount),
    minutes,
  }));
}

/**
 * The `time_off_days` rows of `days`, counted for the Time off with
 * `timeOffId`: each with both its figures.
 */
export const countedRows = (timeOffId: string, days: readonly CountedDay[]) =>
  days.map(({ date, amount, minutes }) => ({
    timeOffId,
    date,
    amount: String(amount),
    minutes,
  }));

/**
 * The Worker's Standing Time off with an end date touching `from` to
 * `to`, other than `except`, by first day: what Open Absence over those
 * days runs into, and doesn't count.
 */
export async function standingWithin(
  on: Kysely<DB>,
  workerId: string,
  from: string,
  to: string,
  except?: string,
): Promise<OverlappingTimeOff[]> {
  return on
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .select([
      "timeOff.id",
      "types.name as typeName",
      "timeOff.state",
      "timeOff.firstDay",
      "timeOff.lastDay",
      "timeOff.startsAfternoon",
      "timeOff.endsMorning",
    ])
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "in", standingStates)
    .where("timeOff.lastDay", "is not", null)
    .where("timeOff.firstDay", "<=", to)
    .where("timeOff.lastDay", ">=", from)
    .$if(except !== undefined, (query) =>
      query.where("timeOff.id", "!=", except!),
    )
    .orderBy("timeOff.firstDay")
    .execute();
}

/** Spans of Time off that has an end date. */
export const spansOf = (pieces: readonly OverlappingTimeOff[]): TimeOffSpan[] =>
  pieces.flatMap((piece) =>
    piece.lastDay === null ? [] : [{ ...piece, lastDay: piece.lastDay }],
  );

/**
 * The Standing Time off of `workerId` sharing a half day with the slots
 * `from` to `to` (`slotsOf`), in `trx`: with an end date, by its slots;
 * an Open Absence, by its days to `today`, the days it holds so far.
 */
export const overlapping = (
  trx: Kysely<DB>,
  workerId: string,
  { from, to }: { from: number; to: number },
  today: string,
  except?: string,
  held?: { from: number; to: number },
) => {
  const wanted = sql`int4range(${from}::int, ${to}::int, '[]')`;
  // Open Absence may have run into the slots `except` held already: only
  // those newly covered must be free of it.
  const fresh = (
    held
      ? [
          { from, to: Math.min(to, held.from - 1) },
          { from: Math.max(from, held.to + 1), to },
        ]
      : [{ from, to }]
  ).filter((piece) => piece.from <= piece.to);
  return trx
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .select([
      "timeOff.id",
      "types.name as typeName",
      "timeOff.state",
      "timeOff.firstDay",
      "timeOff.lastDay",
      "timeOff.startsAfternoon",
      "timeOff.endsMorning",
    ])
    .where("timeOff.workerId", "=", workerId)
    .where("timeOff.state", "in", standingStates)
    .$if(except !== undefined, (query) =>
      query.where("timeOff.id", "!=", except!),
    )
    .where((eb) =>
      eb.or([
        eb.and([
          eb("timeOff.lastDay", "is not", null),
          eb(sql`time_off.slots`, "&&", wanted),
        ]),
        eb.and([
          eb("timeOff.lastDay", "is", null),
          eb.or(
            fresh.map((piece) =>
              eb(
                sql`int4range(
                  (time_off.first_day - date '1970-01-01') * 2 + time_off.starts_afternoon::int,
                  (${today}::date - date '1970-01-01') * 2 + 1,
                  '[]'
                )`,
                "&&",
                sql`int4range(${piece.from}::int, ${piece.to}::int, '[]')`,
              ),
            ),
          ),
        ]),
      ]),
    )
    .orderBy("timeOff.firstDay")
    .executeTakeFirst();
};

/**
 * `column` of the setting a `time_off` row's Arrival or Occasion fixed, in a
 * query on `time_off`: null for Time off for neither.
 */
const fixed = <Value>(
  column: "unit" | "day_count" | "rest_day",
) => sql<Value | null>`coalesce(
  (select ${sql.ref(`arrival_types.${column}`)} from arrival_types
    where arrival_types.arrival_id = time_off.arrival_id
      and arrival_types.type_id = time_off.type_id),
  (select ${sql.ref(`occasions.${column}`)} from occasions
    where occasions.id = time_off.occasion_id)
)`;

/** The unit a `time_off` row's Arrival or Occasion fixed, as `fixed` reads it. */
export const fixedUnit = fixed<Unit>("unit");

/** What a `time_off` row's Arrival or Occasion fixed that it counts in, to select. */
export const fixedColumns = [
  fixedUnit.as("unit"),
  fixed<StoredDayCount>("day_count").as("dayCount"),
  fixed<IsoWeekday>("rest_day").as("restDay"),
] as const;

/** `fixedColumns` as read: each null for Time off for neither. */
export type FixedColumns = { unit: Unit | null } & DayCountColumns;

/** What `fixedColumns` say Time off counts in, nothing for Time off for neither. */
export const fixedCountedIn = ({ unit, dayCount, restDay }: FixedColumns) =>
  unit === null ? undefined : countedInFrom({ unit, dayCount, restDay });

/**
 * Whether a `time_off` row counts Working days, in days or hours, in a
 * query on `time_off`: not in weeks or calendar days, which count days off
 * too (`countsEveryDay`).
 */
export const countsWorkingDays = sql<boolean>`
  coalesce(${fixedUnit}, 'days') <> all(${units.filter(countsEveryDay)}::text[])`;

/**
 * Whether a change of the Worker's Holidays, say, may Recount a `time_off`
 * row, in a query on `time_off`: one that counts Working days, or whose
 * Arrival's or Occasion's Day count leaves Holidays out.
 */
export const mayRecount = sql<boolean>`(${countsWorkingDays}
  or ${fixed("day_count")} is not null)`;

/** Time off as the pages show it, with its Type and counted days. */
export const timeOffQuery = (on: Kysely<DB>) =>
  on
    .selectFrom("timeOff")
    .innerJoin("types", "types.id", "timeOff.typeId")
    .select((eb) => [
      "timeOff.id",
      "timeOff.workerId",
      "timeOff.typeId",
      "types.name as typeName",
      "types.family",
      "timeOff.state",
      "timeOff.firstDay",
      "timeOff.lastDay",
      "timeOff.startsAfternoon",
      "timeOff.endsMorning",
      "timeOff.arrivalId",
      "timeOff.occasionId",
      ...fixedColumns,
      eb
        .selectFrom("timeOffDays")
        .select((days) => days.fn.sum<string>("amount").as("days"))
        .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
        .as("days"),
    ]);

/** A row of `timeOffQuery`. */
type TimeOffRow = {
  days: string | null;
} & FixedColumns &
  Omit<TimeOff, "days" | keyof CountedIn>;

/**
 * Rows of `timeOffQuery` as `TimeOff`, in their order, each with whatever
 * else it was read with: its unit and Day count those its Arrival or its
 * Occasion fixed, else as `daysCountedIn` says, read on `on`.
 */
export async function timeOffOf<Row extends TimeOffRow>(
  on: Kysely<DB>,
  rows: readonly Row[],
): Promise<
  (Omit<Row, "days" | keyof FixedColumns> &
    Pick<TimeOff, "days" | keyof CountedIn>)[]
> {
  const countedIn = await daysCountedIn(
    on,
    rows.filter(({ unit }) => unit === null).map(({ workerId }) => workerId),
  );
  return rows.map(({ days, unit, dayCount, restDay, ...row }) => ({
    ...row,
    days: row.lastDay === null ? null : Number(days ?? 0),
    ...(fixedCountedIn({ unit, dayCount, restDay }) ?? countedIn(row)),
  }));
}

/**
 * Adds the Edited Change `by` made to Time off, from `before` to `after`,
 * with its `reason`, if any, and `Time off changed` in the outbox, whose
 * `before` holds what the Change's does (ADR 0019), and `unit` what its
 * days count, nothing of its Arrival or Occasion.
 */
export async function announceChanged(
  trx: Transaction<DB>,
  by: Author,
  {
    before,
    beforeDays,
    after,
    afterDays,
    typeName,
    reason,
    beforeMinutes,
  }: {
    before: WrittenTimeOff;
    beforeDays: number | null;
    after: WrittenTimeOff;
    afterDays: number | null;
    typeName: string;
    reason?: string;
    /**
     * Its minutes before, for a Recount, which may change them alone: the
     * Change then holds its minutes before and after too.
     */
    beforeMinutes?: number;
  },
): Promise<void> {
  const unit = await unitOf(trx, after);
  // Its counted days are written by now: their minutes, while not Open.
  const afterMinutes =
    afterDays === null ? null : minutesOf(await countedOf(trx, after.id));
  await recordAndAnnounce(
    trx,
    {
      record: "time-off",
      kind: "edited",
      by,
      ...(reason ? { reason } : {}),
      before: {
        ...changeFields(before, beforeDays, unit),
        ...(beforeMinutes === undefined ? {} : { minutes: beforeMinutes }),
      },
      after: {
        ...changeFields(after, afterDays, unit),
        ...(beforeMinutes === undefined ? {} : { minutes: afterMinutes }),
      },
    },
    {
      source: timeSource,
      detailType: timeOffDetailTypes.changed,
      detail: {
        id: newId(),
        by,
        timeOff: timeOffRecordOf(after, afterDays, afterMinutes),
        ...(reason ? { reason } : {}),
        typeName,
        unit,
      },
    } satisfies TimeOffEvent,
  );
}

declare const taken: unique symbol;

/**
 * Says `lockWorker` took the lock on the Worker with `workerId`'s Time off:
 * only it makes one, for use in the transaction it was given.
 */
export interface WorkerLock {
  readonly workerId: string;
  readonly [taken]: true;
}

/**
 * Takes the advisory lock on the Worker with `workerId`'s Time off until
 * `trx` ends: every write to a Worker's Time off takes it (ADR 0067), so
 * Open Absence, which the constraint leaves out, is checked by one write
 * at a time.
 */
export async function lockWorker(
  trx: Transaction<DB>,
  workerId: string,
): Promise<WorkerLock> {
  await sql`select pg_advisory_xact_lock(hashtext(${`time_off:${workerId}`}))`.execute(
    trx,
  );
  return { workerId } as WorkerLock;
}

/** `lockWorker` for each of `workerIds`, in id order, in one query. */
export async function lockWorkers(
  trx: Transaction<DB>,
  workerIds: readonly string[],
): Promise<void> {
  const ids = [...new Set(workerIds)].sort();
  if (ids.length === 0) return;
  await sql`
    select pg_advisory_xact_lock(hashtext('time_off:' || ordered.id))
    from (
      select id from unnest(${ids}::text[]) with ordinality as listed (id, at)
      order by at
    ) ordered
  `.execute(trx);
}
