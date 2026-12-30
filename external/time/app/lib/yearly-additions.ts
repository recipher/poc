/**
 * Yearly additions (ADR 0124): days or hours an Administrator adds to a
 * Worker's Allowance of one Type, every Leave year from a first one until a
 * last one, or with no end. Pure and client-safe.
 */
import type { Country } from "@poc/ui/lib/countries";

import type { Adjustment } from "./balances.ts";
import type { LeaveYearBounds, WorkerLeaveYears } from "./leave-year.ts";
import { type LeaveYearUnit, mostAllowance } from "./policies.ts";
import { heldInMinutes, partsOfOne } from "./unit-facts.ts";
import { hoursAndMinutesOf } from "./units.ts";

export interface YearlyAddition extends Pick<
  Adjustment,
  "id" | "typeId" | "unit" | "dayCount" | "reason"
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
  /** Whose average Working day its amount converts by. */
  amountSetAt: string;
  /** Whether an Administrator stopped it: it counts in no Leave year still open then. */
  stopped?: boolean;
  /** What it was before each change, oldest first. */
  before?: readonly TermsBefore[];
}

/** What of a Yearly addition a change may change. */
export type YearlyTerms = Required<
  Pick<
    YearlyAddition,
    "days" | "firstYearStart" | "lastYearStart" | "reason" | "stopped"
  >
>;

/**
 * What one was until a change on `changedOn`: what it stays in every Leave
 * year that had ended by then, as one may have no Carry-over to keep it.
 */
export type TermsBefore = YearlyTerms &
  Pick<YearlyAddition, "amountSetAt"> & { changedOn: string };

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

/** `addition` as it was when `bounds` ended, or as it is if it hadn't by its last change. */
const asOf = (
  addition: YearlyAddition,
  bounds: LeaveYearBounds,
): YearlyAddition => ({
  ...addition,
  ...addition.before?.find(({ changedOn }) => bounds.end < changedOn),
});

/** Those that count in the Leave year `bounds`, which has no Carry-over. */
export const yearlyAdditionsIn = (
  { country, made }: WorkerYearlyAdditions,
  bounds: LeaveYearBounds,
) =>
  made
    .filter((addition) => addition.country === country)
    .map((addition) => asOf(addition, bounds))
    .filter(
      ({ firstYearStart, lastYearStart, stopped }) =>
        !stopped &&
        firstYearStart <= bounds.end &&
        (lastYearStart === null || lastYearStart >= bounds.start),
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
  | { why: "stopped" }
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
    "country" | "firstYearStart" | "lastYearStart" | "stopped"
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
  if (addition.stopped) return { why: "stopped" };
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
  /** What changing it says it read, so that a change made since is refused. */
  version: number;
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
  /** The Worker's, to choose others from. */
  leaveYears: WorkerLeaveYears;
}

/** What one would bring the Worker's Entitlement to, this Leave year and next. */
export interface YearlyAdditionPreview {
  current: number;
  next: number;
  /** Whether they're what each year earns for the next, not an Entitlement (ADR 0125). */
  forNextYear?: true;
}

/** What a change to one would bring the Entitlement to, in its Type's `unit`. */
export interface YearlyChangePreview {
  unit: LeaveYearUnit;
  was: YearlyAdditionPreview;
  now: YearlyAdditionPreview;
}
