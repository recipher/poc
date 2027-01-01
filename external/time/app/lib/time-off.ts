/**
 * Time off as the pages and the data share it (ADRs 0066, 0067): its
 * states, how its days are counted with Half days at its ends, what it
 * passes over, how far back a Worker may enter it, and how its dates are
 * worded. Pure and client-safe; today is always an argument.
 */
import { formatDate } from "@poc/ui/lib/date";
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

import { addDays, type DaySpan, dayNumber, isoOf } from "./days.ts";
import {
  type CountedInByDate,
  dateCountedIn,
  dayCountOf,
  everyDayCounts,
  leftOut,
  restDayName,
} from "./day-counts.ts";
import type { Backdating, Family } from "./policies.ts";
import { countsEveryDay, heldInMinutes, type Unit } from "./unit-facts.ts";
import { countedText, isOne } from "./units.ts";
import { dayLengthOf, dayOf, type WorkingCalendar } from "./working-days.ts";

/** Time off's five states, as `time_off.state` stores them. */
export const timeOffStates = [
  "requested",
  "approved",
  "declined",
  "cancelled",
  "recorded",
] as const;

/** A state of Time off. */
export type TimeOffState = (typeof timeOffStates)[number];

/** The states of Standing Time off, which holds its days. */
export const standingStates = [
  "requested",
  "approved",
  "recorded",
] as const satisfies readonly TimeOffState[];

/** A state of Standing Time off. */
export type StandingState = (typeof standingStates)[number];

/**
 * `state`, read by a query that keeps to Standing Time off, as the
 * Standing state it is. Throws for any other, which would mean the query
 * let it through.
 */
export function standingState(state: string): StandingState {
  if (!(standingStates as readonly string[]).includes(state)) {
    throw new Error(`Time off in the state ${state} isn't Standing.`);
  }
  return state as StandingState;
}

/**
 * Whether Time off is Leave as the Team Tools give it to an Approver:
 * of the Leave Family, and not for an Arrival. A Worker's Absence and
 * their parental leave never reach the Assistant through their Approver.
 */
export const isTeamLeave = ({
  family,
  arrivalId,
}: {
  family: Family;
  arrivalId: string | null;
}) => family === "leave" && arrivalId === null;

/**
 * `piece` if it's Team Leave (`isTeamLeave`), its last day and days
 * known, as Leave's always are: only Open Absence has no last day, and it
 * isn't Leave. `undefined` for any other Time off.
 */
export function asTeamLeave<
  Piece extends {
    family: Family;
    arrivalId: string | null;
    lastDay: string | null;
    days: number | null;
  },
>(piece: Piece): (Piece & { lastDay: string; days: number }) | undefined {
  const { lastDay, days } = piece;
  return isTeamLeave(piece) && lastDay !== null && days !== null
    ? { ...piece, lastDay, days }
    : undefined;
}

/**
 * Whether Time off counts however its Type does today: it's for neither an
 * Arrival nor an Occasion, which it would count against alone, for good
 * (ADRs 0083, 0103).
 */
export const countsAsItsType = ({
  arrivalId = null,
  occasionId = null,
}: {
  arrivalId?: string | null;
  occasionId?: string | null;
}) => arrivalId === null && occasionId === null;

/** Each state's name, as the pages say it. */
export const stateNames = {
  requested: "Requested",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  recorded: "Recorded",
} as const satisfies Record<TimeOffState, string>;

/**
 * Time off's days: its first and last, and its Half days, which belong to
 * its ends only: the first may start in the afternoon, the last may end
 * after the morning, and one day may be either half.
 */
export interface TimeOffSpan extends DaySpan {
  startsAfternoon: boolean;
  endsMorning: boolean;
}

/**
 * One counted day: its date, 0.5 or 1, and its minutes, the day's length
 * or a Half day's share of it, both fixed when counted.
 */
export interface CountedDay {
  date: string;
  amount: number;
  minutes: number;
}

/**
 * A day's length, in minutes, split into its halves: the morning takes
 * any odd minute, so the two always add up to the day.
 */
export function halfDayMinutes(length: number) {
  const afternoon = Math.floor(length / 2);
  return { morning: length - afternoon, afternoon };
}

/**
 * What the halves `morning` and `afternoon` of `date` count by `calendar`:
 * 0.5 a half, and its share of the day's length.
 */
function countedHalves(
  calendar: WorkingCalendar,
  date: string,
  morning: boolean,
  afternoon: boolean,
): CountedDay {
  const halves = halfDayMinutes(dayLengthOf(calendar, date));
  return {
    date,
    amount: (morning ? 0.5 : 0) + (afternoon ? 0.5 : 0),
    minutes:
      (morning ? halves.morning : 0) + (afternoon ? halves.afternoon : 0),
  };
}

/** What Time off passes over without counting. */
export interface PassedOver {
  /** How many weekend days. */
  weekend: number;
  /** The Holidays, by name, in date order. */
  holidays: string[];
  /** The Closures, by name, `null` for one with none, in date order. */
  closures: (string | null)[];
  /** How many weekly rest days a Day count left out, and which weekday. */
  restDays?: { restDay: IsoWeekday; count: number };
}

/**
 * A span's half-day slots, as `time_off.slots` has them: two a day from
 * 1970-01-01, the morning's even, `from` and `to` both inside it.
 */
export function slotsOf(span: TimeOffSpan) {
  return {
    from: dayNumber(span.firstDay) * 2 + (span.startsAfternoon ? 1 : 0),
    to: dayNumber(span.lastDay) * 2 + (span.endsMorning ? 0 : 1),
  };
}

/** The span of the half days from `from` to `to`, as `slotsOf` counts them. */
const spanOfSlots = (from: number, to: number): TimeOffSpan => ({
  firstDay: isoOf(Math.floor(from / 2)),
  lastDay: isoOf(Math.floor(to / 2)),
  startsAfternoon: from % 2 === 1,
  endsMorning: to % 2 === 0,
});

/**
 * What `is` covers that `was` didn't, before it and after, each in one: to
 * record on its own.
 */
export function newlyCovered(was: TimeOffSpan, is: TimeOffSpan): TimeOffSpan[] {
  const [before, after] = [slotsOf(was), slotsOf(is)];
  return [
    { from: after.from, to: Math.min(after.to, before.from - 1) },
    { from: Math.max(after.from, before.to + 1), to: after.to },
  ].flatMap(({ from, to }) => (from <= to ? [spanOfSlots(from, to)] : []));
}

/** The halves of `date` that `span` holds. */
export function halvesOn(span: TimeOffSpan, date: string) {
  if (date < span.firstDay || date > span.lastDay) {
    return { morning: false, afternoon: false };
  }
  return {
    morning: !(date === span.firstDay && span.startsAfternoon),
    afternoon: !(date === span.lastDay && span.endsMorning),
  };
}

/**
 * The Time off among `timeOff` holding each half of `date`, if any: Open
 * Absence, which has no last day, holds its days to `today`.
 */
export function heldOn<
  Piece extends Omit<TimeOffSpan, "lastDay"> & { lastDay: string | null },
>(timeOff: readonly Piece[], date: string, today: string) {
  let morning: Piece | undefined;
  let afternoon: Piece | undefined;
  // Time off with a last day first: Open Absence never takes a half that
  // Leave it runs into holds (ADR 0067).
  const ordered = [
    ...timeOff.filter(({ lastDay }) => lastDay !== null),
    ...timeOff.filter(({ lastDay }) => lastDay === null),
  ];
  for (const piece of ordered) {
    const lastDay =
      piece.lastDay ?? (today < piece.firstDay ? piece.firstDay : today);
    const halves = halvesOn({ ...piece, lastDay }, date);
    if (halves.morning) morning ??= piece;
    if (halves.afternoon) afternoon ??= piece;
  }
  return { morning, afternoon };
}

/**
 * What `span` counts by `calendar`: a row per Working day inside it, 1 for
 * a whole day and 0.5 for a Half day, each with its minutes, their total,
 * and the days it passes over without counting.
 */
export const countTimeOff = (calendar: WorkingCalendar, span: TimeOffSpan) =>
  countTimeOffIn({ unit: "days" }, calendar, span);

/**
 * What `span` counts in `counts` (ADRs 0084, 0119): in weeks or calendar
 * days, a row of 1 for every day but those its Day count leaves out, which it
 * passes over, as such leave has no Half days, its minutes the day's length
 * (none on a day that isn't a Working day); in Working days, as
 * `countTimeOff` counts. Each day by what its own date counts in, where that
 * differs.
 */
export function countTimeOffIn(
  counts: CountedInByDate,
  calendar: WorkingCalendar,
  span: TimeOffSpan,
) {
  const days: CountedDay[] = [];
  const passedOver: PassedOver = { weekend: 0, holidays: [], closures: [] };
  for (
    let day = dayNumber(span.firstDay);
    day <= dayNumber(span.lastDay);
    day++
  ) {
    const date = isoOf(day);
    const its = dateCountedIn(counts, date);
    if (!countsEveryDay(its.unit)) {
      const what = dayOf(calendar, date);
      if (what.kind === "weekend") passedOver.weekend++;
      else if (what.kind === "holiday") passedOver.holidays.push(what.name);
      else if (what.kind === "closure") passedOver.closures.push(what.name);
      else {
        const { morning, afternoon } = halvesOn(span, date);
        days.push(countedHalves(calendar, date, morning, afternoon));
      }
      continue;
    }
    const out = leftOut(dayCountOf(its) ?? everyDayCounts, calendar, date);
    if (out === undefined) {
      days.push({ date, amount: 1, minutes: dayLengthOf(calendar, date) });
    } else if ("holiday" in out) {
      passedOver.holidays.push(out.holiday);
    } else {
      const count = (passedOver.restDays?.count ?? 0) + 1;
      passedOver.restDays = { restDay: out.restDay, count };
    }
  }
  return {
    days,
    total: days.reduce((total, { amount }) => total + amount, 0),
    passedOver,
  };
}

/** "a", "a and b", "a, b and c". */
const listed = (items: readonly string[]) =>
  items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

/**
 * What Time off passes over, in words: "2 weekend days, Christmas Day
 * (Holiday), Christmas shutdown (Closure)", or nothing when it passes over
 * nothing. Rest days a Day count left out are named: "2 Sundays".
 */
export function passedOverText({
  weekend,
  holidays,
  closures,
  restDays,
}: PassedOver) {
  const parts: string[] = [];
  if (weekend > 0) {
    parts.push(`${weekend} weekend ${weekend === 1 ? "day" : "days"}`);
  }
  if (restDays) {
    const name = restDayName(restDays.restDay);
    parts.push(`${restDays.count} ${name}${restDays.count === 1 ? "" : "s"}`);
  }
  if (holidays.length > 0) {
    parts.push(
      `${listed(holidays)} (${holidays.length === 1 ? "Holiday" : "Holidays"})`,
    );
  }
  if (closures.length > 0) {
    parts.push(
      `${listed(closures.map((name) => name ?? "a Closure"))} (${closures.length === 1 ? "Closure" : "Closures"})`,
    );
  }
  return parts.length > 0 ? parts.join(", ") : undefined;
}

/**
 * What Time off `counted` comes to in `unit`, as `countedText` words it:
 * in hours its minutes, and otherwise its days.
 */
export const countedTotal = (
  unit: Unit,
  counted: { total: number; days: readonly { minutes: number }[] },
) =>
  heldInMinutes(unit)
    ? counted.days.reduce((sum, { minutes }) => sum + minutes, 0)
    : counted.total;

/** Whether `span` holds nothing: one day, starting in its afternoon and ending at midday. */
export const isEmptyDay = (span: TimeOffSpan) =>
  span.firstDay === span.lastDay && span.startsAfternoon && span.endsMorning;

/** What `isEmptyDay` says of Open Absence being ended, at the choice of where it ends. */
export const emptyDayText =
  "It starts that afternoon, so it can’t end at midday";

/**
 * What's wrong with `span` as dates, whatever its Type: a last day before
 * the first, or one day both starting in the afternoon and ending at
 * midday. Nothing when it's whole.
 */
export function spanProblem(span: TimeOffSpan) {
  if (span.lastDay < span.firstDay) {
    return "The last day can’t be before the first";
  }
  if (isEmptyDay(span)) {
    return "One day can be all day, the morning or the afternoon";
  }
  return undefined;
}

/**
 * A Worker's first and last days employed: their Start date, and their
 * Leaving date when one is set.
 */
export interface EmployedDays {
  startDate: string;
  leavingDate: string | null;
}

/** Why days fall outside a Worker's employment, and the date they pass. */
export type OutsideEmployment =
  | { problem: "beforeStartDate"; startDate: string }
  | { problem: "afterLeavingDate"; leavingDate: string };

/**
 * Why the days `firstDay` to `lastDay` are refused, for everyone: a day
 * of them falls before the Start date or after the Leaving date of
 * `employed`. For a correction, only days `was` didn't already cover are
 * refused, so Time off standing outside the two stays as it is. Nothing
 * when none does.
 */
export function outsideEmployment(
  { firstDay, lastDay }: DaySpan,
  { startDate, leavingDate }: EmployedDays,
  was?: DaySpan,
): OutsideEmployment | undefined {
  // Whether the days `from` to `to` hold one `was` didn't cover.
  const newly = (from: string, to: string) =>
    from <= to &&
    (was === undefined || from < was.firstDay || to > was.lastDay);
  const dayBefore = addDays(startDate, -1);
  if (newly(firstDay, lastDay < dayBefore ? lastDay : dayBefore)) {
    return { problem: "beforeStartDate", startDate };
  }
  if (leavingDate !== null) {
    const dayAfter = addDays(leavingDate, 1);
    if (newly(firstDay > dayAfter ? firstDay : dayAfter, lastDay)) {
      return { problem: "afterLeavingDate", leavingDate };
    }
  }
  return undefined;
}

/** A counted day of Standing Time off, with its Type's name and state. */
export interface NamedDay {
  typeName: string;
  state: (typeof standingStates)[number];
  date: string;
  /** 0.5 or 1. */
  amount: number;
  /** The unit an Arrival's or Occasion's leave counts in; Working days without it. */
  unit?: Unit;
}

/**
 * The counted days of Standing Time off standing outside the Worker's
 * employment, in words, as My time off and their page in Team both say it: a
 * sentence for the days `before` the Start date and one for those `after`
 * the Leaving date, each summing the days of each Type and state, in date
 * order: "Leaving 31 Mar 2027: 3 days of Approved Annual leave fall after
 * it." Leave for an Arrival counts in its own unit ("1 week 5 days of
 * Requested Maternity leave"). A Leaving date before `today` has gone
 * ("Left"). Nothing for none.
 */
export function outsideNotes(
  { startDate, leavingDate }: EmployedDays,
  {
    before,
    after,
  }: { before: readonly NamedDay[]; after: readonly NamedDay[] },
  today: string,
): string[] {
  const summed = (days: readonly NamedDay[]) => {
    const groups = new Map<
      string,
      { key: string; unit: Unit; total: number }
    >();
    for (const day of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
      const unit = day.unit ?? "days";
      // A Type's older Time off may be in another unit, never added to it.
      const key = `${stateNames[day.state]} ${day.typeName}`;
      const inUnit = `${key} ${unit}`;
      const group = groups.get(inUnit) ?? { key, unit, total: 0 };
      group.total += day.amount;
      groups.set(inUnit, group);
    }
    const parts = [...groups.values()].map(
      ({ key, unit, total }) => `${countedText(total, unit)} of ${key}`,
    );
    const [only] = groups.values();
    const several = parts.length > 1 || !isOne(only!.total, only!.unit);
    return { parts, verb: several ? "fall" : "falls" };
  };
  const listed = (parts: string[]) =>
    parts.length > 1
      ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`
      : parts[0];
  const notes: string[] = [];
  if (before.length > 0) {
    const { parts, verb } = summed(before);
    notes.push(
      `Started ${formatDate(startDate)}: ${listed(parts)} ${verb} before it.`,
    );
  }
  if (leavingDate !== null && after.length > 0) {
    const { parts, verb } = summed(after);
    notes.push(
      `${leavingDate < today ? "Left" : "Leaving"} ${formatDate(leavingDate)}: ${listed(parts)} ${verb} after it.`,
    );
  }
  return notes;
}

/**
 * The earliest first day a Worker may give Time off of a Type backdated
 * as `backdating`, today being `today`: today itself when it can't be
 * backdated, as starting today isn't backdating; that many days back; or
 * none when it's backdated without limit. It binds the Worker, not an
 * Approver.
 */
export function earliestFirstDay(backdating: Backdating, today: string) {
  if (backdating === "unlimited") return undefined;
  return addDays(today, backdating === "none" ? 0 : -backdating);
}

/**
 * The state new Time off starts in: for a Type that needs approval,
 * Requested when its Worker asks, backdated or not; Recorded for one that
 * doesn't, whoever enters it. What an Approver records passes its first
 * Approval step where it can (`recordingOf`).
 */
export const startingState = (approval: boolean): TimeOffState =>
  approval ? "requested" : "recorded";

/**
 * Time off's dates in words: "15 Jun 2026", "15 Jun 2026 (morning)", or
 * "15 Jun 2026 (afternoon) – 19 Jun 2026 (morning)".
 */
export function spanText(span: TimeOffSpan) {
  if (span.firstDay === span.lastDay) {
    const half = span.endsMorning
      ? " (morning)"
      : span.startsAfternoon
        ? " (afternoon)"
        : "";
    return `${formatDate(span.firstDay)}${half}`;
  }
  return `${formatDate(span.firstDay)}${span.startsAfternoon ? " (afternoon)" : ""} – ${formatDate(span.lastDay)}${span.endsMorning ? " (morning)" : ""}`;
}

/**
 * The days Time off counts once its dates change from `before`, which
 * counted `counted`, to `after` (ADR 0066): a day still covered, with the
 * same halves, keeps its row (or its lack of one) as it was; a day newly
 * covered, or whose halves change, is counted by `calendar` now; the rest
 * are gone. Leave in weeks or calendar days (`counts`) counts each newly
 * covered day but those its Day count leaves out.
 */
export function correctedDays(
  before: TimeOffSpan,
  counted: readonly CountedDay[],
  after: TimeOffSpan,
  calendar: WorkingCalendar,
  counts: CountedInByDate,
) {
  const kept = new Map(counted.map((day) => [day.date, day]));
  const fresh = new Map(
    countTimeOffIn(counts, calendar, after).days.map((day) => [day.date, day]),
  );
  const days: CountedDay[] = [];
  for (
    let day = dayNumber(after.firstDay);
    day <= dayNumber(after.lastDay);
    day++
  ) {
    const date = isoOf(day);
    const was = halvesOn(before, date);
    const is = halvesOn(after, date);
    const stillCovered =
      (was.morning || was.afternoon) &&
      was.morning === is.morning &&
      was.afternoon === is.afternoon;
    const row = stillCovered ? kept.get(date) : fresh.get(date);
    if (row !== undefined) days.push(row);
  }
  return {
    days,
    total: days.reduce((total, { amount }) => total + amount, 0),
  };
}

/** Open Absence as its count reads it: where it starts. */
export interface OpenStart {
  firstDay: string;
  startsAfternoon: boolean;
}

/**
 * What Open Absence starting at `open` counts by `calendar` from its first
 * day through `through` (ADRs 0066, 0067): each Working day's halves, less
 * those `others`, the Worker's other Standing Time off, hold, as Leave it
 * runs into keeps its days. In weeks or calendar days (`counts`), each day it
 * counts that none of `others` holds any of, as those have no Half days.
 */
export function countOpenAbsence(
  calendar: WorkingCalendar,
  open: OpenStart,
  through: string,
  others: readonly TimeOffSpan[],
  counts: CountedInByDate,
) {
  const days: CountedDay[] = [];
  if (through >= open.firstDay) {
    const span = { ...open, lastDay: through, endsMorning: false };
    for (const day of countTimeOffIn(counts, calendar, span).days) {
      const { date } = day;
      const { morning, afternoon } = halvesOn(span, date);
      const held = others.map((other) => halvesOn(other, date));
      if (countsEveryDay(dateCountedIn(counts, date).unit)) {
        if (!held.some((halves) => halves.morning || halves.afternoon)) {
          days.push(day);
        }
        continue;
      }
      const free = (half: "morning" | "afternoon") =>
        !held.some((halves) => halves[half]);
      const row = countedHalves(
        calendar,
        date,
        morning && free("morning"),
        afternoon && free("afternoon"),
      );
      if (row.amount > 0) days.push(row);
    }
  }
  return {
    days,
    total: days.reduce((total, { amount }) => total + amount, 0),
  };
}

/**
 * Whether Time off of a Type needing `approval`, starting on `firstDay`,
 * may have no last day on `today`: only Absence needing no approval that
 * has begun.
 */
export function mayBeOpen(approval: boolean, firstDay: string, today: string) {
  return !approval && firstDay <= today;
}
