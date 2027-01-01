/**
 * A Balance's Allowance drawn across its Leave year (ADR 0086): one part per
 * period its Working patterns split it into, as wide as its share of the
 * year and as tall as its share of the Full-time week, or of the most above
 * it, with the line that sums it up. Pure and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

import { type Balance, type Entitlement, proRatedDaysOf } from "./balances.ts";
import { dayNumber } from "./days.ts";
import {
  amountText,
  daysText,
  type LeaveYearUnit,
  hoursText,
  shownIn,
} from "./policies.ts";
import { byUnit, countsEveryDay } from "./unit-facts.ts";
import {
  byDate,
  patternOn,
  totalOf,
  type WorkingPattern,
} from "./working-patterns.ts";
import { forNextYearReason, proRatedInSumText } from "./entitlement-text.ts";
import { ordinarySourceText, sourceInSumText } from "./carry-overs.ts";

export interface StripWeeks {
  patterns: readonly WorkingPattern[];
  workingWeek: readonly IsoWeekday[];
  standardDay: number;
}

export interface StripPart {
  from: string;
  offset: number;
  width: number;
  height: number;
  tone: number | null;
  label: string;
}

const percentText = (share: number) => `${Math.round(share * 1000) / 10}%`;

/** A week's worth in `unit`: "28h/wk", "4 days/wk". */
const weekText = (days: number, minutes: number, unit: LeaveYearUnit) =>
  `${byUnit(unit, {
    days: () => daysText(days),
    hours: () => hoursText(Math.round(minutes)),
    calendarDays: () => daysText(days),
  })}/wk`;

/**
 * `balance`'s Allowance across its Leave year, split at each Working
 * pattern's date where they pro-rate it, from the Start date to the
 * Leaving date where they cut it: none when neither leaves a day. A part
 * with no pattern is the Working week, at full height; where the Type
 * isn't pro-rated, a single full-height part says so. None, too, when it
 * would be one full-height part across the whole year: full-time all
 * year has no shape to draw, and the line under it says it.
 */
export function allowanceStripOf(
  {
    bounds,
    entitlement,
    unit,
  }: Pick<Balance, "bounds" | "entitlement" | "unit">,
  { patterns, workingWeek, standardDay }: StripWeeks,
): StripPart[] {
  const of = dayNumber(bounds.end) - dayNumber(bounds.start) + 1;
  const { proRated } = entitlement;
  const from = proRated?.from?.day ?? bounds.start;
  const to = proRated?.to ?? bounds.end;
  const periods = proRated?.periods ?? [
    {
      from,
      to,
      days: proRated ? proRated.days : of,
      ratio: 1,
      patternId: null,
    },
  ];
  const everyDay = countsEveryDay(unit);
  // In calendar days, no Working pattern shapes it (ADR 0119).
  const series = everyDay ? [] : byDate(patterns);
  // Patterns in force while employed, yet no periods: the Type isn't pro-rated.
  const notProRated =
    !everyDay &&
    proRated?.periods === undefined &&
    series.some(
      (pattern) =>
        pattern.from <= (entitlement.wholeTo ?? to) &&
        (pattern.from > from || patternOn(series, from) === pattern),
    );
  const shown = periods.filter(({ days }) => days > 0);
  const tallest = Math.max(1, ...shown.map(({ ratio }) => ratio));
  const parts = shown.map((period) => {
    const index = series.findIndex(({ id }) => id === period.patternId);
    const pattern = series[index];
    const week = notProRated
      ? "not pro-rated"
      : pattern
        ? weekText(
            pattern.minutes.filter((minutes) => minutes > 0).length /
              pattern.weeks,
            totalOf(pattern.minutes) / pattern.weeks,
            unit,
          )
        : weekText(workingWeek.length, workingWeek.length * standardDay, unit);
    const share = period.ratio !== 1 ? ` · ${percentText(period.ratio)}` : "";
    return {
      from: period.from,
      offset: (dayNumber(period.from) - dayNumber(bounds.start)) / of,
      width: period.days / of,
      height: period.ratio / tallest,
      tone: pattern ? index : null,
      label: everyDay
        ? `from ${formatDate(period.from, { year: false })}`
        : `from ${formatDate(period.from, { year: false })}: ${week}${share}`,
    };
  });
  const flat =
    !notProRated &&
    tallest === 1 &&
    parts.length === 1 &&
    parts.every(
      ({ offset, width, height }) =>
        offset === 0 && width === 1 && height === 1,
    );
  return flat ? [] : parts;
}

/**
 * The line under the strip: the Allowance, full-time but in calendar days, each
 * Yearly addition to it, what pro-rating
 * brings it to, then what's added to it or taken off, each signed:
 * "187h 30m full-time, pro-rated to 163h 34m, + 4h Long service".
 */
export function allowanceLineOf(entitlement: Entitlement, unit: LeaveYearUnit) {
  const {
    allowance,
    yearlyAdditions = [],
    proRated,
    paused,
    floatingHolidays = 0,
    adjustments = [],
    carryOvers = [],
    lapse = 0,
    forNextYear,
  } = entitlement;
  const signed = (amount: number, what: string) =>
    `${amount < 0 ? "−" : "+"} ${amountText(Math.abs(amount), unit)} ${what}`;
  const parts = [
    // The same whatever they work, so never a full-time one (ADR 0119).
    `${amountText(allowance, unit)} ${countsEveryDay(unit) ? "a year" : "full-time"}`,
    ...yearlyAdditions.map(({ days, reason }) => signed(days, reason)),
  ];
  if (proRated) {
    const days = proRatedDaysOf(entitlement);
    const comesTo = amountText(days, unit);
    parts.push(
      proRated.byMonth
        ? `${comesTo} ${proRatedInSumText(proRated, days)}`
        : `pro-rated to ${comesTo}`,
    );
  }
  if (paused) parts.push(signed(-paused.cut, "paused"));
  if (forNextYear) {
    parts.push(
      signed(-shownIn(unit)(forNextYear.days), forNextYearReason(forNextYear)),
    );
  }
  if (floatingHolidays > 0) {
    parts.push(signed(floatingHolidays, "Floating Holidays"));
  }
  for (const carryOver of carryOvers) {
    const { days, parts: carriedParts = [] } = carryOver;
    if (days !== 0) parts.push(signed(days, ordinarySourceText(carryOver)));
    for (const part of carriedParts) {
      if (part.days > 0) {
        parts.push(signed(part.days, sourceInSumText(part, carryOver)));
      }
    }
  }
  if (lapse > 0) parts.push(signed(-lapse, "lapsed"));
  parts.push(...adjustments.map(({ days, reason }) => signed(days, reason)));
  return parts.join(", ");
}
