/**
 * Yearly additions (ADR 0124): days or hours an Administrator adds to a
 * Worker's Allowance of one Type, every Leave year from a first one until a
 * last one, or with no end. Pure and client-safe.
 */
import type { Country } from "@poc/ui/lib/countries";

import type { Adjustment } from "./balances.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import { type LeaveYearUnit, mostAllowance } from "./policies.ts";
import { heldInMinutes, partsOfOne } from "./unit-facts.ts";
import { hoursAndMinutesOf } from "./units.ts";

export interface YearlyAddition extends Pick<
  Adjustment,
  "id" | "typeId" | "unit" | "dayCount" | "reason" | "madeAt"
> {
  /** Its amount in `unit`: days, or in hours, minutes. Always above 0. */
  days: number;
  /** It counts only while the Worker is in it. */
  country: Country;
  /**
   * The first days of the first and last Leave years it was made for. Each
   * stands for whichever Leave year contains it, wherever they start now, as an
   * Adjustment's does.
   */
  firstYearStart: string;
  /** None where it has no end. */
  lastYearStart: string | null;
}

/** A Worker's Yearly additions, with the Country that says which count. */
export interface WorkerYearlyAdditions {
  /** The Country the Worker is in now. */
  country: string;
  made: readonly YearlyAddition[];
}

/** One as a Leave year counts it, `days` in the year's unit. */
export type CountedAddition = Pick<YearlyAddition, "id" | "days" | "reason">;

/** For Leave years that are nobody's, or closed: those go by their Carry-over's. */
export const noYearlyAdditions: WorkerYearlyAdditions = {
  country: "",
  made: [],
};

/** Those that count in the open Leave year `bounds`. */
export const yearlyAdditionsIn = (
  { country, made }: WorkerYearlyAdditions,
  bounds: LeaveYearBounds,
) =>
  made.filter(
    (addition) =>
      addition.country === country &&
      addition.firstYearStart <= bounds.end &&
      (addition.lastYearStart === null ||
        addition.lastYearStart >= bounds.start),
  );

export const yearlyTotalOf = (
  additions: readonly Pick<CountedAddition, "days">[] = [],
) => additions.reduce((total, { days }) => total + days, 0);

/** What a form sends for a last Leave year where it has no end. */
export const noEnd = "none";

/** The most of one, as of an Allowance: a year of days, or in hours its minutes. */
const mostOf = (unit: LeaveYearUnit) =>
  heldInMinutes(unit) ? mostAllowance * 24 * 60 : mostAllowance;

/** Whether one may be of `amount` in `unit`, in minutes where that's hours. */
export const isYearlyAmount = (unit: LeaveYearUnit, amount: number) =>
  amount > 0 &&
  amount <= mostOf(unit) &&
  Number.isInteger(amount * partsOfOne(unit));

/** The amount in `unit` typed into a form, or nothing where one can't be of it. */
export function yearlyAmountTyped(
  unit: LeaveYearUnit,
  {
    days = "",
    hours,
    minutes,
  }: {
    days?: string | undefined;
    hours?: string | undefined;
    minutes?: string | undefined;
  },
) {
  const amount = heldInMinutes(unit)
    ? hoursAndMinutesOf(hours, minutes)
    : Number(days);
  return amount !== undefined && isYearlyAmount(unit, amount)
    ? amount
    : undefined;
}

/** Why one doesn't count in the Leave year the Worker is in. */
export type NotCounting =
  | { why: "ended" }
  | { why: "country"; madeFor: Country }
  | { why: "type" }
  | { why: "toCome"; from: string };

/**
 * Why `addition` doesn't count in the Leave year `bounds`, or nothing where it
 * does: first what won't change by itself. `countsPerLeaveYear` is whether its
 * Type does for the Worker, who is in `country`, and `from` the first day of
 * its first Leave year as that stands now.
 */
export function notCountingIn(
  addition: Pick<
    YearlyAddition,
    "country" | "firstYearStart" | "lastYearStart"
  >,
  {
    bounds,
    country,
    countsPerLeaveYear,
    from,
  }: {
    bounds: LeaveYearBounds;
    country: string;
    countsPerLeaveYear: boolean;
    from: string;
  },
): NotCounting | undefined {
  if (
    addition.lastYearStart !== null &&
    addition.lastYearStart < bounds.start
  ) {
    return { why: "ended" };
  }
  if (addition.country !== country) {
    return { why: "country", madeFor: addition.country };
  }
  if (!countsPerLeaveYear) return { why: "type" };
  if (addition.firstYearStart > bounds.end) return { why: "toCome", from };
  return undefined;
}

/** One as the Entitlements Section lists it, `amount` in the unit it was made in. */
export interface ListedYearlyAddition {
  id: string;
  workerName: string;
  typeName: string;
  unit: LeaveYearUnit;
  amount: number;
  reason: string;
  /** Its first and last Leave years, wherever they start now. */
  first: LeaveYearBounds;
  /** None where it has no end. */
  last: LeaveYearBounds | null;
  madeAt: string;
  madeBy: { name: string };
  notCounting?: NotCounting;
}

/** What one would bring the Worker's Entitlement to, this Leave year and next. */
export interface YearlyAdditionPreview {
  current: number;
  next: number;
}
