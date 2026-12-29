/**
 * Reads of Workers' Time off over dates of each one's own, in one go for as
 * many Workers as are asked: what a list of them reads no more queries for
 * than one of them.
 */
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import type { StandingDay } from "../lib/balances.ts";
import { columnsCountedIn, everyDayCounts } from "../lib/day-counts.ts";
import { addDays, dayNumber } from "../lib/days.ts";
import type { ArrivalUnit, OccasionUnit } from "../lib/policies.ts";
import {
  type CountedDay,
  countOpenAbsence,
  standingState,
  countsAsItsType,
  standingStates,
  type TimeOffState,
} from "../lib/time-off.ts";
import { workingCalendarOf } from "../lib/working-days.ts";
import { readWorkersCountedIn } from "./counted-in.server.ts";
import {
  type OverlappingTimeOff,
  spansOf,
  type TimeOff,
  timeOffOf,
  timeOffQuery,
  yearsTouching,
} from "./time-off-core.server.ts";
import { workingCalendarInputs } from "./workers.server.ts";
import { groupedBy } from "../lib/grouped.ts";

/** A Worker, and the days asked of them, `from` to `to`. */
export interface WorkerSpan {
  workerId: string;
  from: string;
  to: string;
}

/** The Workers of `spans`, and the first and last days any of them asks. */
export const reachOf = (spans: readonly WorkerSpan[]) => ({
  ofWorkers: sql<string>`any(${spans.map(({ workerId }) => workerId)}::text[])`,
  first: spans.reduce(
    (day, { from }) => (from < day ? from : day),
    spans[0]!.from,
  ),
  last: spans.reduce((day, { to }) => (to > day ? to : day), spans[0]!.to),
});

/** Each of `spans`' Workers with those of `rows` that are theirs and `within` it. */
const bySpan = <Row extends { workerId: string }>(
  spans: readonly WorkerSpan[],
  rows: readonly Row[],
  within: (row: Row, span: WorkerSpan) => boolean,
) => {
  const theirs = groupedBy(
    rows,
    ({ workerId }) => workerId,
    (row) => row,
  );
  return new Map(
    spans.map((span) => [
      span.workerId,
      (theirs.get(span.workerId) ?? []).filter((row) => within(row, span)),
    ]),
  );
};

/**
 * The Time off in `states` touching each of `spans`, a span a Worker, by
 * first day, with its Type: Open Absence too.
 */
export async function readTimeOffTouching<State extends TimeOffState>(
  db: Kysely<DB>,
  spans: readonly WorkerSpan[],
  states: readonly State[],
): Promise<Map<string, (TimeOff & { state: State })[]>> {
  if (spans.length === 0) return new Map();
  const { ofWorkers, first, last } = reachOf(spans);
  const rows = await timeOffQuery(db)
    .where("timeOff.workerId", "=", ofWorkers)
    .where("timeOff.state", "in", states)
    .where("timeOff.firstDay", "<=", last)
    .where((eb) =>
      eb.or([
        eb("timeOff.lastDay", "is", null),
        eb("timeOff.lastDay", ">=", first),
      ]),
    )
    .orderBy("timeOff.firstDay")
    .orderBy("timeOff.id")
    .execute();
  return bySpan(
    spans,
    // The query keeps only rows in `states`.
    (await timeOffOf(db, rows)) as (TimeOff & { state: State })[],
    ({ firstDay, lastDay }, { from, to }) =>
      firstDay <= to && (lastDay === null || lastDay >= from),
  );
}

/**
 * The Standing Open Absence of each Worker with `workerIds` who has some,
 * by Worker, read in one go, with the days it counts
 * since its last write through `today`, or through their Leaving date when
 * that's earlier, as their Copy holds it: Open Absence counts nothing after
 * it. By the calendar now, less the days of the Time off it runs into (ADR
 * 0066), and what it runs into so far. For an Occasion, in the unit it
 * fixed (`occasionUnit`), by its Day count.
 */
export async function openSinceOf(
  on: Kysely<DB>,
  workerIds: readonly string[],
  today: string,
) {
  if (workerIds.length === 0) return new Map<string, never>();
  const absences = await on
    .selectFrom("timeOff")
    .innerJoin("workerCopies", "workerCopies.id", "timeOff.workerId")
    .leftJoin("occasions", "occasions.id", "timeOff.occasionId")
    .select([
      "timeOff.id",
      "timeOff.workerId",
      "timeOff.typeId",
      "timeOff.occasionId",
      "occasions.unit as occasionUnit",
      "occasions.dayCount",
      "occasions.restDay",
      "timeOff.firstDay",
      "timeOff.startsAfternoon",
      "timeOff.countedTo",
      "workerCopies.leavingDate",
      (eb) =>
        eb
          .selectFrom("timeOffDays")
          .select((days) => days.fn.max("date").as("lastCounted"))
          .whereRef("timeOffDays.timeOffId", "=", "timeOff.id")
          .as("lastCounted"),
    ])
    .where("timeOff.workerId", "=", sql<string>`any(${[...workerIds]}::text[])`)
    .where("timeOff.state", "=", "recorded")
    .where("timeOff.lastDay", "is", null)
    .execute();
  const countedIn = await readWorkersCountedIn(
    on,
    absences.map(({ workerId }) => workerId),
  );
  // Only a Worker with Open Absence, one at most each, is read further.
  const toCount = absences.map((open) => {
    const since = open.countedTo ?? open.lastCounted;
    return {
      open,
      from: since === null ? open.firstDay : addDays(since, 1),
      through: countedThrough(today, open.leavingDate),
    };
  });
  const counting = toCount.filter(({ from, through }) => from <= through);
  const [touching, calendars] = await Promise.all([
    readTimeOffTouching(
      on,
      absences.map(({ workerId, firstDay }) => ({
        workerId,
        from: firstDay,
        to: today,
      })),
      standingStates,
    ),
    workingCalendarInputs(
      on,
      counting.map(({ open }) => open.workerId),
      [
        ...new Set(
          counting.flatMap(({ open, through }) =>
            yearsTouching(open.firstDay, through),
          ),
        ),
      ],
    ),
  ]);
  return new Map(
    toCount.map(({ open, from, through }) => {
      const runsInto = touching
        .get(open.workerId)!
        .filter(({ lastDay }) => lastDay !== null)
        .map(overlappingOf);
      const calendar = calendars.get(open.workerId);
      const days: CountedDay[] = calendar
        ? countOpenAbsence(
            workingCalendarOf(calendar),
            open,
            through,
            spansOf(runsInto),
            open.occasionUnit === null
              ? (date) => countedIn(open, date)
              : columnsCountedIn({ ...open, unit: open.occasionUnit }),
          ).days.filter(({ date }) => date >= from)
        : [];
      return [open.workerId, { open, runsInto, days }] as const;
    }),
  );
}

/** What Time off that Open Absence runs into is shown and counted by. */
const overlappingOf = ({
  id,
  typeName,
  state,
  firstDay,
  lastDay,
  startsAfternoon,
  endsMorning,
}: TimeOff): OverlappingTimeOff => ({
  id,
  typeName,
  state,
  firstDay,
  lastDay,
  startsAfternoon,
  endsMorning,
});

/** `openSinceOf` one Worker, or nothing where they have none. */
export const openSince = async (
  on: Kysely<DB>,
  workerId: string,
  today: string,
) => (await openSinceOf(on, [workerId], today)).get(workerId);

/**
 * The last day Open Absence counts through on `today`: today, or the
 * Leaving date `leavingDate` when that's earlier.
 */
export const countedThrough = (today: string, leavingDate: string | null) =>
  leavingDate !== null && leavingDate < today ? leavingDate : today;

/** Each Worker's Open Absence, as `openSinceOf` reads it. */
type OpenSince = Awaited<ReturnType<typeof openSinceOf>>;

/** `openSinceOf` the Workers of `spans`. */
const openIn = (
  db: Kysely<DB>,
  spans: readonly WorkerSpan[],
  today: string,
): Promise<OpenSince> =>
  openSinceOf(
    db,
    spans.map(({ workerId }) => workerId),
    today,
  );

/** The counted days of the Standing Time off of the Workers of `spans`, by date, as a query. */
function countedDaysQuery(db: Kysely<DB>, spans: readonly WorkerSpan[]) {
  const { ofWorkers, first, last } = reachOf(spans);
  return db
    .selectFrom("timeOffDays")
    .innerJoin("timeOff", "timeOff.id", "timeOffDays.timeOffId")
    .select([
      "timeOff.workerId",
      "timeOff.typeId",
      "timeOff.state",
      "timeOffDays.date",
      "timeOffDays.amount",
      "timeOffDays.minutes",
    ])
    .where("timeOff.workerId", "=", ofWorkers)
    .where("timeOff.state", "in", standingStates)
    .where("timeOffDays.date", ">=", first)
    .where("timeOffDays.date", "<=", last)
    .orderBy("timeOffDays.date")
    .orderBy("timeOff.id");
}

/** Whether a day falls in a span. */
const inSpan = ({ date }: { date: string }, { from, to }: WorkerSpan) =>
  date >= from && date <= to;

/** A row of `countedDaysQuery` as the day it counts. */
const standingDayOf = ({
  typeId,
  state,
  date,
  amount,
  minutes,
}: {
  typeId: string;
  state: string;
  date: string;
  amount: string;
  minutes: number;
}): StandingDay => ({
  typeId,
  state: standingState(state),
  date,
  amount: Number(amount),
  minutes,
});

/** `days` with those of a Worker's Open Absence in `span` since its last write, by date. */
const withOpen = <Day extends StandingDay>(
  days: readonly Day[],
  span: WorkerSpan,
  worked: readonly Day[],
): Day[] =>
  [...days, ...worked.filter((day) => inSpan(day, span))].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

/**
 * `days` of one Worker with each date costing a Type one day at most: a
 * morning and an afternoon entered apart each count whole once their Type is
 * in calendar days (ADR 0119), so one that isn't only Requested stands for
 * both. In Working days no two ever make more.
 */
function onceADay(days: readonly StandingDay[]): StandingDay[] {
  const keyOf = ({ typeId, date }: StandingDay) => `${typeId} ${date}`;
  const whole = new Map<string, StandingDay>();
  for (const day of days) {
    const other = whole.get(keyOf(day));
    if (day.amount < 1 || (other && other.state !== "requested")) continue;
    if (!other || day.state !== "requested") whole.set(keyOf(day), day);
  }
  return days.filter((day) => (whole.get(keyOf(day)) ?? day) === day);
}

/**
 * Each counted day in each of `spans`, a span a Worker, of their Standing
 * Time off, as `TimeOffReads.standingDays` says. Open Absence's days since
 * its last write are read for those with some alone, unless `open` has them.
 */
export async function readStandingDays(
  db: Kysely<DB>,
  spans: readonly WorkerSpan[],
  today: string,
  open: OpenSince | Promise<OpenSince> = openIn(db, spans, today),
): Promise<Map<string, StandingDay[]>> {
  if (spans.length === 0) return new Map();
  const [rows, opens] = await Promise.all([
    countedDaysQuery(db, spans)
      // Time off for an Arrival or an Occasion counts against it alone,
      // in its own unit.
      .where("timeOff.arrivalId", "is", null)
      .where("timeOff.occasionId", "is", null)
      .execute(),
    open,
  ]);
  const stored = bySpan(spans, rows, inSpan);
  return new Map(
    spans.map((span) => {
      const days = onceADay(stored.get(span.workerId)!.map(standingDayOf));
      const since = opens.get(span.workerId);
      if (!since || since.open.occasionId !== null) {
        return [span.workerId, days];
      }
      const { typeId } = since.open;
      const worked = since.days.map((day): StandingDay => ({
        ...day,
        typeId,
        state: "recorded",
      }));
      return [span.workerId, withOpen(days, span, worked)];
    }),
  );
}

/**
 * Each counted day in each of `spans`, a span a Worker, of their Standing
 * leave for an Arrival, as `TimeOffReads.arrivalDays` says.
 */
export async function readArrivalDays(
  db: Kysely<DB>,
  spans: readonly WorkerSpan[],
): Promise<Map<string, (StandingDay & { unit: ArrivalUnit })[]>> {
  if (spans.length === 0) return new Map();
  const rows = await countedDaysQuery(db, spans)
    .innerJoin("arrivalTypes", (join) =>
      join
        .onRef("arrivalTypes.arrivalId", "=", "timeOff.arrivalId")
        .onRef("arrivalTypes.typeId", "=", "timeOff.typeId"),
    )
    .select("arrivalTypes.unit")
    .execute();
  const stored = bySpan(spans, rows, inSpan);
  return new Map(
    spans.map(({ workerId }) => [
      workerId,
      stored.get(workerId)!.map((row) => ({
        ...standingDayOf(row),
        unit: row.unit as ArrivalUnit,
      })),
    ]),
  );
}

/**
 * Each counted day in each of `spans`, a span a Worker, of their Standing
 * Time off for an Occasion, as `TimeOffReads.occasionDays` says, its Open
 * Absence as `readStandingDays` has it.
 */
export async function readOccasionDays(
  db: Kysely<DB>,
  spans: readonly WorkerSpan[],
  today: string,
  open: OpenSince | Promise<OpenSince> = openIn(db, spans, today),
): Promise<Map<string, (StandingDay & { unit: OccasionUnit })[]>> {
  if (spans.length === 0) return new Map();
  const [rows, opens] = await Promise.all([
    countedDaysQuery(db, spans)
      .innerJoin("occasions", "occasions.id", "timeOff.occasionId")
      .select("occasions.unit")
      .execute(),
    open,
  ]);
  const stored = bySpan(spans, rows, inSpan);
  return new Map(
    spans.map((span) => {
      const days = stored
        .get(span.workerId)!
        .map((row) => ({ ...standingDayOf(row), unit: row.unit }));
      const since = opens.get(span.workerId);
      const unit = since?.open.occasionUnit ?? null;
      if (!since || unit === null) return [span.workerId, days];
      const { typeId } = since.open;
      const worked = since.days.map((day) => ({
        ...day,
        typeId,
        state: "recorded" as const,
        unit,
      }));
      return [span.workerId, withOpen(days, span, worked)];
    }),
  );
}

/** A day inside leave that its Day count leaves out. */
export interface LeftOutDay extends StandingDay {
  unit: "calendarDays";
  /** The Arrival the leave is for, null where it's for an Occasion or neither. */
  arrivalId: string | null;
}

/**
 * Each day in each of `spans`, a span a Worker, inside their Standing Time
 * off in calendar days that its Day count leaves out, a Holiday say, by date:
 * the one its Arrival or its Occasion fixed, else the one its Type counts by
 * on that day (`readWorkersCountedIn`). It uses nothing, so no day is stored for it, but one the
 * Worker works is a Working day the leave covers all the same: `minutes` is
 * left at 0, for the reader's calendar to say. Open Absence's run to
 * `today`, less those the Time off it runs into holds.
 */
export async function readLeftOutDays(
  db: Kysely<DB>,
  spans: readonly WorkerSpan[],
  today: string,
  open: OpenSince | Promise<OpenSince> = openIn(db, spans, today),
): Promise<Map<string, LeftOutDay[]>> {
  if (spans.length === 0) return new Map();
  const { ofWorkers, first, last } = reachOf(spans);
  const [rows, opens] = await Promise.all([
    db
      .selectFrom("timeOff")
      .leftJoin("arrivalTypes", (join) =>
        join
          .onRef("arrivalTypes.arrivalId", "=", "timeOff.arrivalId")
          .onRef("arrivalTypes.typeId", "=", "timeOff.typeId"),
      )
      .leftJoin("occasions", "occasions.id", "timeOff.occasionId")
      .select([
        "timeOff.workerId",
        "timeOff.typeId",
        "timeOff.arrivalId",
        "timeOff.occasionId",
        "timeOff.state",
        "timeOff.firstDay",
        "timeOff.lastDay",
        sql<string[]>`array(select time_off_days.date::text from time_off_days
          where time_off_days.time_off_id = time_off.id)`.as("counted"),
      ])
      .where("timeOff.workerId", "=", ofWorkers)
      .where("timeOff.state", "in", standingStates)
      .where("timeOff.firstDay", "<=", last)
      .where((eb) =>
        eb.or([
          eb("timeOff.lastDay", "is", null),
          eb("timeOff.lastDay", ">=", first),
        ]),
      )
      .where((eb) =>
        eb.or([
          eb("arrivalTypes.dayCount", "is not", null),
          eb("occasions.dayCount", "is not", null),
          // For neither, whichever may: its Policy or a closed year says.
          eb.and([
            eb("timeOff.arrivalId", "is", null),
            eb("timeOff.occasionId", "is", null),
            eb.or([
              eb.exists(
                eb
                  .selectFrom("policyTypes")
                  .select("policyTypes.typeId")
                  .whereRef("policyTypes.typeId", "=", "timeOff.typeId")
                  .where("policyTypes.dayCount", "is not", null),
              ),
              eb.exists(
                eb
                  .selectFrom("carryOvers")
                  .select("carryOvers.id")
                  .whereRef("carryOvers.typeId", "=", "timeOff.typeId")
                  .whereRef("carryOvers.workerId", "=", "timeOff.workerId")
                  .where("carryOvers.dayCount", "is not", null),
              ),
              eb.exists(
                eb
                  .selectFrom("countedUntil")
                  .select("countedUntil.typeId")
                  .whereRef("countedUntil.typeId", "=", "timeOff.typeId")
                  .whereRef("countedUntil.workerId", "=", "timeOff.workerId")
                  .where("countedUntil.dayCount", "is not", null),
              ),
            ]),
          ]),
        ]),
      )
      .orderBy("timeOff.firstDay")
      .orderBy("timeOff.id")
      .execute(),
    open,
  ]);
  const plain = rows.filter(countsAsItsType);
  const countedIn =
    plain.length > 0
      ? await readWorkersCountedIn(
          db,
          plain.map(({ workerId }) => workerId),
        )
      : undefined;
  const leftOut = rows.flatMap((row) => {
    // One in Working days has no row for a day off, or for one that has
    // become a Working day since: neither is left out by a Day count.
    const mayLeaveOut = (date: string) =>
      !countsAsItsType(row) ||
      (countedIn!(row, date).dayCount ?? everyDayCounts).days !== "every";
    const since = row.lastDay === null ? opens.get(row.workerId) : undefined;
    const lastDay =
      row.lastDay ?? countedThrough(today, since?.open.leavingDate ?? null);
    const counted = new Set([
      ...row.counted,
      ...(since?.days ?? []).map(({ date }) => date),
    ]);
    const isHeld = (date: string) =>
      since?.runsInto.some(
        (other) => other.firstDay <= date && date <= other.lastDay!,
      ) ?? false;
    const length = dayNumber(lastDay) - dayNumber(row.firstDay) + 1;
    return Array.from({ length }, (_, index) => addDays(row.firstDay, index))
      .filter(
        (date) => !counted.has(date) && !isHeld(date) && mayLeaveOut(date),
      )
      .map((date) => ({
        workerId: row.workerId,
        typeId: row.typeId,
        arrivalId: row.arrivalId,
        state: standingState(row.state),
        date,
        amount: 1,
        minutes: 0,
        unit: "calendarDays" as const,
      }));
  });
  return bySpan(spans, leftOut, inSpan);
}
