/**
 * Time off as the pages and the data share it (ADRs 0066, 0067): its
 * states, how its days are counted with Half days at its ends, what it
 * passes over, how far back a Worker may enter it, and how its dates are
 * worded. Pure and client-safe; today is always an argument.
 */
import { addDays, dayNumber, isoOf, shortDayText } from "./days.ts";
import type { Backdating } from "./policies.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";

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
export interface TimeOffSpan {
  firstDay: string;
  lastDay: string;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

/** One counted day: its date and 0.5 or 1. */
export interface CountedDay {
  date: string;
  amount: number;
}

/** What Time off passes over without counting. */
export interface PassedOver {
  /** How many weekend days. */
  weekend: number;
  /** The Holidays, by name, in date order. */
  holidays: string[];
  /** The Closures, by name, `null` for one with none, in date order. */
  closures: (string | null)[];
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
 * What `span` counts by `calendar`: a row per Working day inside it, 1 for
 * a whole day and 0.5 for a Half day, their total, and the days it passes
 * over without counting.
 */
export function countTimeOff(calendar: WorkingCalendar, span: TimeOffSpan) {
  const days: CountedDay[] = [];
  const passedOver: PassedOver = { weekend: 0, holidays: [], closures: [] };
  for (
    let day = dayNumber(span.firstDay);
    day <= dayNumber(span.lastDay);
    day++
  ) {
    const date = isoOf(day);
    const what = dayOf(calendar, date);
    if (what.kind === "weekend") passedOver.weekend++;
    else if (what.kind === "holiday") passedOver.holidays.push(what.name);
    else if (what.kind === "closure") passedOver.closures.push(what.name);
    else {
      const { morning, afternoon } = halvesOn(span, date);
      days.push({ date, amount: (morning ? 0.5 : 0) + (afternoon ? 0.5 : 0) });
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
 * nothing.
 */
export function passedOverText({ weekend, holidays, closures }: PassedOver) {
  const parts: string[] = [];
  if (weekend > 0) {
    parts.push(`${weekend} weekend ${weekend === 1 ? "day" : "days"}`);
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
 * What's wrong with `span` as dates, whatever its Type: a last day before
 * the first, or one day both starting in the afternoon and ending at
 * midday. Nothing when it's whole.
 */
export function spanProblem(span: TimeOffSpan) {
  if (span.lastDay < span.firstDay) {
    return "The last day can’t be before the first";
  }
  if (
    span.firstDay === span.lastDay &&
    span.startsAfternoon &&
    span.endsMorning
  ) {
    return "One day can be all day, the morning or the afternoon";
  }
  return undefined;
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
 * The state Time off a Worker enters starts in: Requested for a Type that
 * needs approval, backdated or not, and Recorded for one that doesn't.
 */
export function startingState(approval: boolean): TimeOffState {
  return approval ? "requested" : "recorded";
}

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
    return `${shortDayText(span.firstDay)}${half}`;
  }
  return `${shortDayText(span.firstDay)}${span.startsAfternoon ? " (afternoon)" : ""} – ${shortDayText(span.lastDay)}${span.endsMorning ? " (morning)" : ""}`;
}
