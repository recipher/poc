/**
 * Entitlements and Balances (ADR 0069): worked out when read from the
 * Worker's Effective Policy as it stands today, their Start date and their
 * counted days of Standing Time off, for any Leave year. Nothing here is
 * stored. Pure and client-safe; today is always an argument.
 */
import { dayNumber, shortDayText } from "./days.ts";
import { leaveYearBounds, type LeaveYearBounds } from "./leave-year.ts";
import {
  daysText,
  type LeaveYear,
  type Type,
  type TypeSettings,
} from "./policies.ts";

/** How an Entitlement was pro-rated: from which day, how many of the year's days. */
export interface ProRating {
  /** The day it runs from: the Start date. */
  from: string;
  /** The calendar days of the Leave year from `from` to its end. */
  days: number;
  /** The calendar days in the whole Leave year. */
  of: number;
}

/**
 * An Entitlement: the Allowance a Leave year, and the days it comes to,
 * with how it was pro-rated when the Start date cuts the year short.
 */
export interface Entitlement {
  allowance: number;
  days: number;
  proRated?: ProRating;
}

/**
 * The Entitlement an `allowance` a Leave year comes to in the Leave year
 * `bounds`, for a Worker who started on `startDate`: the whole of it when
 * they started before the year, otherwise pro-rated by the calendar days
 * from the Start date to the year's end, rounded up to the nearest half
 * day, and none when the year ended before they started.
 */
export function entitlementOf(
  allowance: number,
  bounds: LeaveYearBounds,
  startDate: string,
): Entitlement {
  if (startDate <= bounds.start) return { allowance, days: allowance };
  const of = dayNumber(bounds.end) - dayNumber(bounds.start) + 1;
  const days = Math.max(0, dayNumber(bounds.end) - dayNumber(startDate) + 1);
  // Rounded up in half days, whole numbers, so nothing else is rounded.
  const halves = Math.ceil((allowance * 2 * days) / of);
  return {
    allowance,
    days: halves / 2,
    proRated: { from: startDate, days, of },
  };
}

/** One counted day of Standing Time off, as `time_off_days` holds it. */
export interface StandingDay {
  typeId: string;
  state: "requested" | "approved" | "recorded";
  date: string;
  /** 0.5 or 1. */
  amount: number;
}

/**
 * What's left of one Type's Entitlement in one Leave year: the days taken
 * (gone, of Approved or Recorded Time off), booked (still to come of
 * them) and awaiting a decision (Requested), and what's left once they're
 * all taken, below nothing when overdrawn.
 */
export interface Balance {
  type: Pick<Type, "id" | "name" | "family">;
  /** The calendar year the Leave year starts in. */
  year: number;
  bounds: LeaveYearBounds;
  entitlement: Entitlement;
  taken: number;
  booked: number;
  awaiting: number;
  left: number;
}

/**
 * A Worker's Balances in the Leave year starting in `year`, one per Type
 * of their Effective Policy (its `leaveYear` and `types`) that counts
 * against an Entitlement, in its order: each Entitlement from the Start
 * date `startDate`, less the Standing `days` falling in that Leave year,
 * a day gone once it's before `today`.
 */
export function balancesOf({
  leaveYear,
  types,
  year,
  startDate,
  days,
  today,
}: {
  leaveYear: LeaveYear;
  types: readonly {
    type: Pick<Type, "id" | "name" | "family">;
    settings: TypeSettings;
  }[];
  year: number;
  startDate: string;
  days: readonly StandingDay[];
  today: string;
}): Balance[] {
  const bounds = leaveYearBounds(leaveYear, year);
  return types.flatMap(({ type, settings }) => {
    if (settings.allowance === null) return [];
    const entitlement = entitlementOf(settings.allowance, bounds, startDate);
    let taken = 0;
    let booked = 0;
    let awaiting = 0;
    for (const day of days) {
      if (day.typeId !== type.id) continue;
      if (day.date < bounds.start || day.date > bounds.end) continue;
      if (day.state === "requested") awaiting += day.amount;
      else if (day.date < today) taken += day.amount;
      else booked += day.amount;
    }
    return [
      {
        type: { id: type.id, name: type.name, family: type.family },
        year,
        bounds,
        entitlement,
        taken,
        booked,
        awaiting,
        left: entitlement.days - taken - booked - awaiting,
      },
    ];
  });
}

/** What a request leaves of one Leave year's Balance. */
export interface Leaves {
  year: number;
  bounds: LeaveYearBounds;
  /** The days it counts in that Leave year. */
  days: number;
  /** What the Balance comes to with them, below nothing when overdrawn. */
  left: number;
  /** How many of its days are more than was left, or 0. */
  more: number;
}

/**
 * What a request of the Type `typeId`, counting `counted` days, leaves of
 * each Leave year's Balance it falls in, in date order: nothing for a
 * Type with no Balance, nor for a Leave year without one in `balances`.
 * With `awaiting`, the request is Requested already, so the Balances
 * count it: what it leaves is each Balance as it stands, as its card says
 * to the Approver deciding it.
 */
export function leavesOf(
  balances: readonly Balance[],
  typeId: string,
  counted: readonly { date: string; amount: number }[],
  { awaiting = false }: { awaiting?: boolean } = {},
): Leaves[] {
  const leaves: Leaves[] = [];
  for (const balance of balances) {
    if (balance.type.id !== typeId) continue;
    const { start, end } = balance.bounds;
    const days = counted
      .filter(({ date }) => date >= start && date <= end)
      .reduce((total, { amount }) => total + amount, 0);
    if (days === 0) continue;
    const left = awaiting ? balance.left : balance.left - days;
    leaves.push({
      year: balance.year,
      bounds: balance.bounds,
      days,
      left,
      more: Math.min(days, Math.max(0, -left)),
    });
  }
  return leaves.sort((a, b) => a.year - b.year);
}

/** A Balance's days left as the pages say them: "3 days left", "2 days over". */
export const leftText = (left: number) =>
  left < 0 ? `${daysText(-left)} over` : `${daysText(left)} left`;

/**
 * How `entitlement` of the Type `typeName` is made up, in sentences: the
 * Allowance a Leave year and, where the Start date pro-rates it, what it
 * comes to and why. Worded alike for the Worker and their Approver.
 */
export function madeUpText(typeName: string, entitlement: Entitlement) {
  const { allowance, days, proRated } = entitlement;
  const sentences = [
    allowance === 0
      ? `The Policy gives no ${typeName} a Leave year.`
      : `The Policy gives ${daysText(allowance)} of ${typeName} a Leave year.`,
  ];
  if (proRated && allowance > 0) {
    const from = shortDayText(proRated.from);
    sentences.push(
      proRated.days === 0
        ? `The Start date, ${from}, is after this Leave year, so there’s none of it.`
        : `The Start date, ${from}, leaves ${proRated.days} of the Leave year’s ${proRated.of} days, so it’s pro-rated to ${daysText(days)}, rounded up to the nearest half day.`,
    );
  }
  return sentences;
}

/**
 * What a request leaves of a Type's Balances (`leavesOf`), in sentences,
 * and a warning for each Leave year it takes more of than is left, naming
 * the Leave year only when it crosses one. A warning, never a refusal.
 */
export function leavesText(typeName: string, leaves: readonly Leaves[]) {
  const inYear = (entry: Leaves) =>
    leaves.length > 1
      ? ` in the Leave year to ${shortDayText(entry.bounds.end)}`
      : "";
  return {
    leaves: leaves.map((entry) =>
      entry.left < 0
        ? `Leaves ${typeName} ${daysText(-entry.left)} over${inYear(entry)}.`
        : `Leaves ${daysText(entry.left)} of ${typeName}${inYear(entry)}.`,
    ),
    warnings: leaves
      .filter(({ more }) => more > 0)
      .map(
        (entry) =>
          `That’s ${daysText(entry.more)} more ${typeName} than is left${inYear(entry)}.`,
      ),
  };
}
