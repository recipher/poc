/**
 * Yearly additions (ADR 0124): days or hours an Administrator adds to a
 * Worker's Allowance of one Type, every Leave year from a first one until a
 * last one, or with no end. Pure and client-safe.
 */
import type { Country } from "@poc/ui/lib/countries";

import type { Adjustment } from "./balances.ts";
import type { LeaveYearBounds } from "./leave-year.ts";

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
