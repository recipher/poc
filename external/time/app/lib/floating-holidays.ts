/**
 * Floating Holidays (ADR 0078): under a Policy whose Holidays are
 * Floating, as many days as a Worker has Holidays in a Leave year join the
 * Entitlement of the Type it names, beside the Allowance. Worked out when
 * read (ADR 0069), from the Copies as they stand, exactly and not pro rata.
 * Pure and client-safe.
 */
import type { SnapshotHoliday } from "@poc/events";
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

import type { Employment } from "./balances.ts";
import {
  countsPerLeaveYearIn,
  type EffectivePolicy,
} from "./effective-policy.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import { worksOn } from "./working-days.ts";
import {
  lengthUnder,
  patternOn,
  type WorkingPattern,
} from "./working-patterns.ts";

/** Why Floating Holidays add nothing, as `floatingHolidaysTrouble` says it. */
export type FloatingHolidaysTrouble =
  | "withdrawn"
  | "notCounting"
  | "countsPerRollingPeriod"
  | "countsPerOccasion"
  | "countsPerArrival"
  | "countsCalendarDays"
  | "notOffered";

/** The warning a Policy's page gives when its Floating Holidays add nothing. */
export const floatingHolidaysWarning = (
  typeName: string,
  trouble: FloatingHolidaysTrouble,
) =>
  `Holidays float into ${typeName}, which ${
    {
      withdrawn: "is withdrawn here",
      notCounting: "doesn’t count against an Entitlement here",
      countsPerRollingPeriod: "counts per Rolling period here",
      countsPerOccasion: "counts per Occasion here",
      countsPerArrival: "counts per Arrival here",
      countsCalendarDays: "counts in calendar days here",
      notOffered: "isn’t offered here",
    }[trouble]
  }, so they add nothing.`;

/**
 * What a Worker's Floating Holidays are counted from: their Country and
 * Region, the Country-years held (of any Country and year: only their
 * Country's count), their Country's Working week, and their Working
 * patterns, if any. A Worker's `WorkingCalendarInput` is one.
 */
export interface HeldHolidays {
  worker: { country: string; region: string | null };
  countryYears: readonly {
    country: string;
    year: number;
    holidays: readonly SnapshotHoliday[];
  }[];
  workingWeek: readonly IsoWeekday[];
  patterns?: readonly WorkingPattern[];
}

/**
 * How many Floating Holidays a Worker has in the Leave year `bounds`:
 * their Country's and Region's Holidays, each by the date it's observed
 * on and once however many fall on it, on a day they work (`worksOn`: by
 * the Working pattern in force on it, else their Working week),
 * from their Start date to their Leaving date, if any, inclusive. Their
 * Legal Entity's Worked Holidays and Closures make no difference.
 */
export function floatingHolidaysCount(
  held: HeldHolidays,
  bounds: LeaveYearBounds,
  employment: Employment,
): number {
  return floatingHolidayDates(held, bounds, employment).size;
}

/**
 * What a Worker's Floating Holidays in the Leave year `bounds` add in a
 * Type counted in hours, in minutes: each one's length on its day (as
 * `floatingHolidaysCount` finds them), by the Working pattern in force on
 * it, or `standardDay` minutes with none.
 */
export function floatingHolidaysMinutes(
  held: HeldHolidays,
  bounds: LeaveYearBounds,
  employment: Employment,
  standardDay: number,
): number {
  let minutes = 0;
  for (const date of floatingHolidayDates(held, bounds, employment)) {
    const pattern = patternOn(held.patterns ?? [], date);
    minutes += pattern ? lengthUnder(pattern, date) : standardDay;
  }
  return minutes;
}

/** The dates of `floatingHolidaysCount`'s Holidays. */
function floatingHolidayDates(
  held: HeldHolidays,
  bounds: LeaveYearBounds,
  { startDate, leavingDate }: Employment,
): Set<string> {
  const from = startDate > bounds.start ? startDate : bounds.start;
  const to =
    leavingDate != null && leavingDate < bounds.end ? leavingDate : bounds.end;
  const { worker, countryYears } = held;
  const dates = new Set<string>();
  for (const countryYear of countryYears) {
    if (countryYear.country !== worker.country) continue;
    for (const holiday of countryYear.holidays) {
      const applies =
        holiday.regions.length === 0 ||
        (worker.region !== null && holiday.regions.includes(worker.region));
      const date = holiday.observed ?? holiday.date;
      if (applies && date >= from && date <= to && worksOn(held, date)) {
        dates.add(date);
      }
    }
  }
  return dates;
}

/**
 * The Type a Worker's Holidays float into under `policy`, with what
 * they're counted from (`held`): only when their Holidays are Floating,
 * into a Type that counts against an Entitlement for them. Nothing
 * otherwise, so nothing is added.
 */
export function floatingOf(
  policy: Pick<EffectivePolicy, "holidays" | "stack" | "types">,
  held: HeldHolidays,
): FloatingInto | undefined {
  const { holidays } = policy.holidays;
  if (holidays.kind !== "floating") return undefined;
  const offered = policy.types.some(({ type }) => type.id === holidays.typeId);
  if (!offered || !countsPerLeaveYearIn(policy.stack, holidays.typeId))
    return undefined;
  return { typeId: holidays.typeId, held };
}

/** The Type a Worker's Holidays float into, and what they're counted from. */
export interface FloatingInto {
  typeId: string;
  held: HeldHolidays;
}
