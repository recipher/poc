/**
 * A Balance in words: what's left of it, "None yet", and what its Leave
 * year's end does to it (ADR 0073). Worked out by `balancesOf`. Pure and
 * client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";

import type { Balance } from "./balances.ts";
import { wontLapseText, type YearEnd } from "./carry-overs.ts";
import type { Expected } from "./expected-carry-over.ts";
import { carriedYearText } from "./leave-year-names.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import type { NoneYet } from "./none-yet.ts";
import {
  amountText,
  daysText,
  type LeaveYearUnit,
  figureText,
  hoursText,
  shownIn,
} from "./policies.ts";
import { byUnit } from "./unit-facts.ts";

export const noneYetText = (
  { from, days, earnedMonthly, amountUntold }: NoneYet,
  unit: LeaveYearUnit,
) =>
  amountUntold
    ? `from ${formatDate(from)}`
    : `${amountText(days, unit)} from ${formatDate(from)}${earnedMonthly ? ", earned monthly" : ""}`;

/**
 * What Team's list says of a Worker by the first `balance` on their cards,
 * of the Leave year today falls in: "Annual leave: 5 days left to 14 Jul
 * 2027", or "Annual leave: None yet, 10 days from 1 Apr 2027".
 */
export function balanceLineText({
  type,
  unit,
  bounds,
  left,
  noneYet,
}: Balance) {
  return `${type.name}: ${
    noneYet && left === 0
      ? `None yet, ${noneYetText(noneYet, unit)}`
      : `${leftText(left, unit)} to ${formatDate(bounds.end)}`
  }`;
}

export const overText = (amount: number, unit: LeaveYearUnit) =>
  `${amountText(amount, unit)} over`;

/**
 * A Balance's days left as the pages say them: "3 days left", "2 days
 * over"; in hours, minutes, "74h 19m left", "−3h 15m left" below nothing.
 */
export const leftText = (left: number, unit: LeaveYearUnit) =>
  byUnit(unit, {
    days: () => (left < 0 ? overText(-left, unit) : `${daysText(left)} left`),
    hours: () => `${hoursText(left)} left`,
    calendarDays: () =>
      left < 0 ? overText(-left, unit) : `${amountText(left, unit)} left`,
  });

/**
 * What a Leave year has earned to be taken only from the next (ADR 0125), on a
 * line of its own, never added to what's left: "Earned for the Leave year from
 * 1 Jan 2028: 10 days so far, of 20 · 1.67 more on 31 Jul · 5 days of it used
 * early". A leaver's is theirs on their Leaving date instead.
 */
export function forNextYearText(
  {
    days,
    earned,
    early,
    shares = [],
    yearStart,
    usableFrom,
    onLeaving,
  }: NonNullable<Balance["forNextYear"]>,
  unit: LeaveYearUnit,
  today: string,
) {
  const shown = shownIn(unit);
  const inUnit = (amount: number) => amountText(shown(amount), unit);
  const figure = (amount: number) => figureText(shown(amount), unit);
  const next = shares.find(({ on, amount }) => on > today && amount > 0);
  return [
    `${onLeaving ? "Earned this Leave year" : `Earned for the Leave year from ${formatDate(yearStart)}`}: ${
      next ? `${inUnit(earned)} so far, of ${figure(days)}` : inUnit(days)
    }`,
    ...(next
      ? [
          `${figure(next.amount)} more on ${formatDate(next.on, { year: false })}`,
        ]
      : []),
    ...(onLeaving
      ? [`usable on the Leaving date, ${formatDate(usableFrom)}`]
      : usableFrom > yearStart
        ? [
            `usable from ${formatDate(usableFrom)}, once the Waiting period is over`,
          ]
        : []),
    ...(early > 0 ? [`${inUnit(early)} of it used early`] : []),
  ].join(" · ");
}

/**
 * That a Balance rests on what's only expected to carry into it (ADR 0125):
 * "That counts 20 days expected to carry over from 2027, which may change until
 * it ends."
 */
export const expectedText = (
  { days, leftIn }: Expected,
  unit: LeaveYearUnit,
) => {
  const amount = amountText(Math.abs(shownIn(unit)(days)), unit);
  return `That ${days < 0 ? `takes off ${amount} over` : `counts ${amount}`} expected to carry over from ${carriedYearText(leftIn)}, which may change until it ends.`;
};

/** That what a Leave year after the next has can't be known before `from`. */
export const notKnownText = ({ end }: LeaveYearBounds, from: string) =>
  `What there’ll be to take in the Leave year to ${formatDate(end)} isn’t known until ${formatDate(from)}.`;

/**
 * A Leave year's end as its card's row says it: when (`when`), what
 * carries over and lapses (`what`), a deficit in one sentence, and, for a
 * forecast, that it's as the Policy stands, beside the date carried days
 * would be usable to, or that they won't lapse (`detail`). Once ended, what
 * did, with no detail.
 */
export function yearEndText(
  yearEnd: YearEnd,
  unit: LeaveYearUnit,
): {
  when: string;
  what: string;
  detail?: string;
} {
  const {
    ended,
    left,
    carried,
    lapse,
    deficitCarries,
    expiryDate,
    keptOnLeaving,
    cutDown,
  } = yearEnd;
  const stands = cutDown ? asCutDown : asPolicyStands;
  const inUnit = (amount: number) => amountText(amount, unit);
  const when = ended
    ? "When the year ended:"
    : `On ${formatDate(yearEnd.lastDay, { year: false })}:`;
  if (left < 0) {
    const over = overText(-left, unit);
    const what = ended
      ? deficitCarries
        ? `${over} carried into the next`
        : `${over} were written off`
      : deficitCarries
        ? `${over} will carry into next year`
        : `${over} will be written off`;
    return ended ? { when, what } : { when, what, detail: stands };
  }
  const kept = yearEnd.protected ?? 0;
  const passing = yearEnd.passing ?? 0;
  const parts = [
    ...(passing > 0
      ? [
          `${inUnit(passing)} carried ${ended ? "passed through" : "will pass through"}`,
        ]
      : []),
    ...(kept > 0
      ? [
          `${kept} Protected day${kept === 1 ? "" : "s"} ${ended ? "carried over" : "will carry over"}`,
        ]
      : []),
    // With two Tiers (ADR 0088), what each carries and its date.
    ...(carried > 0 && yearEnd.tiers
      ? yearEnd.tiers
          .filter((tier) => tier.carried > 0)
          .map(
            (tier) =>
              `${inUnit(tier.carried)} ${ended ? "carried over" : "will carry over"}${tier.keptOnLeaving ? `, and ${wontLapseText(tier.keptOnLeaving)}` : tier.expiryDate === null ? " for good" : ` to ${formatDate(tier.expiryDate)}`}`,
          )
      : carried > 0
        ? [`${inUnit(carried)} ${ended ? "carried over" : "will carry over"}`]
        : kept > 0 || passing > 0
          ? []
          : [`nothing ${ended ? "carried over" : "will carry over"}`]),
    ...(lapse > 0
      ? [`${inUnit(lapse)} ${ended ? "lapsed" : "will lapse"}`]
      : []),
  ];
  const what = parts.join(" · ");
  if (ended) return { when, what };
  return {
    when,
    what,
    detail:
      carried <= 0 || yearEnd.tiers
        ? stands
        : expiryDate === null
          ? `never expiring, ${stands}`
          : keptOnLeaving
            ? `${cutDown ? `${allThatsLeft(lapse)}, ` : ""}${stands}; those carried ${wontLapseText(keptOnLeaving)}`
            : cutDown
              ? `${allThatsLeft(lapse)}, usable to ${formatDate(expiryDate)}, ${stands}`
              : `usable to ${formatDate(expiryDate, { year: false })}, ${stands}`,
  };
}

/** What a forecast says it is. */
const asPolicyStands = "as the Policy stands";

/** What a cut-down year's does, whatever its Policy says (ADR 0106). */
const asCutDown = "as this Leave year was cut down";

/**
 * What of a cut-down year carries over: all that's left, or of its own days
 * alone where some carried into it, `lapse`, lapse by its end.
 */
export const allThatsLeft = (lapse: number) =>
  lapse > 0 ? "all that’s left of its own" : "all that’s left";

/** An amount of a pot: a bare number of days, or in hours, "1h 30m". */
export const potAmountText = (amount: number, unit: LeaveYearUnit) =>
  figureText(amount, unit);
