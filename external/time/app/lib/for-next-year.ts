/**
 * Leave earned in one Leave year and taken only from the next (ADR 0125): what
 * the year earns, kept apart from what can be used in it. Pure and client-safe.
 */
import type { Share } from "./accrual.ts";
import type { Employment, Entitlement } from "./balances.ts";
import { addDays } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";

/** What a Leave year earns to be taken only from the next (ADR 0125). */
export interface EarnedForNextYear {
  /** What the whole year earns, cut down as its Allowance is. */
  days: number;
  /** When each part of it lands, while it's still being earned. */
  shares?: Share[];
  /** The next Leave year's first day. */
  yearStart: string;
  /**
   * The first day it can be used: `yearStart`, the day after a Waiting period
   * that ends later, or the Leaving date.
   */
  usableFrom: string;
  /** Whether that's their Leaving date, so it's never carried over. */
  onLeaving?: true;
}

/** The Leaving date where it's in the Leave year `bounds`, its last day included, unlike `leavingIn`. */
const leavingByEndOf = (
  { leavingDate }: Employment,
  { start, end }: LeaveYearBounds,
) =>
  leavingDate && leavingDate >= start && leavingDate <= end
    ? leavingDate
    : undefined;

/**
 * `allowed`, what the Allowance gives the Leave year `bounds`, with it kept
 * apart as `forNextYear`. Where the year `closes`, or from the Leaving date on
 * `today`, it's `given` in the year after all, which Time off still takes last
 * (`takenLast`): after everything carried in, however long that lasts.
 */
export function keptForNextYear(
  allowed: Entitlement,
  {
    bounds,
    employment,
    closes,
    today,
  }: {
    bounds: LeaveYearBounds;
    employment: Employment;
    closes: boolean;
    today: string | undefined;
  },
): { given: Entitlement; takenLast: number } {
  const { shares, days, waitingPeriod } = allowed;
  const leaves = leavingByEndOf(employment, bounds);
  if (closes || (leaves && today !== undefined && today >= leaves)) {
    return { given: allowed, takenLast: days };
  }
  const given = { ...allowed };
  delete given.shares;
  delete given.leavingDate;
  if (days <= 0) return { given, takenLast: 0 };
  const yearStart = addDays(bounds.end, 1);
  given.days = 0;
  given.forNextYear = {
    days,
    ...(shares && { shares }),
    yearStart,
    usableFrom:
      leaves ??
      (waitingPeriod && waitingPeriod.yoursFrom > yearStart
        ? waitingPeriod.yoursFrom
        : yearStart),
    ...(leaves && { onLeaving: true }),
  };
  return { given, takenLast: 0 };
}

/** What a Balance says of what its Leave year earns for the next. */
export interface EarnedSoFar extends EarnedForNextYear {
  /** What of it is earned by today. */
  earned: number;
  /** The Standing Time off beyond what's usable, which comes off it. */
  early: number;
}

/** `forNextYear` on `today`, of a Balance with `left` to use now. */
export const earnedSoFar = (
  forNextYear: EarnedForNextYear,
  { left, today }: { left: number; today: string },
): EarnedSoFar => ({
  ...forNextYear,
  earned: forNextYear.shares
    ? forNextYear.shares.reduce(
        (sum, { on, amount }) => (on <= today ? sum + amount : sum),
        0,
      )
    : forNextYear.days,
  early: Math.max(0, -left),
});
