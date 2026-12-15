/**
 * Floating Holidays (ADR 0078): under a Policy whose Holidays are
 * Floating, as many days as a Worker has Holidays in a Leave year join the
 * Entitlement of the Type it names, beside the Allowance. Worked out when
 * read (ADR 0069), from the Copies as they stand, exactly and not pro rata.
 * Pure and client-safe.
 */
import type { SnapshotHoliday } from "@poc/events";

import type { Employment } from "./balances.ts";
import { isoWeekdayOf, type IsoWeekday } from "./days.ts";
import {
  countsPerLeaveYearIn,
  type EffectivePolicy,
} from "./effective-policy.ts";
import type { LeaveYearBounds } from "./leave-year.ts";

/**
 * What a Worker's Floating Holidays are counted from: their Country and
 * Region, the Country-years held (of any Country and year: only their
 * Country's count), and their Country's Working week. A Worker's
 * `WorkingCalendarInput` is one.
 */
export interface HeldHolidays {
  worker: { country: string; region: string | null };
  countryYears: readonly {
    country: string;
    year: number;
    holidays: readonly SnapshotHoliday[];
  }[];
  workingWeek: readonly IsoWeekday[];
}

/**
 * How many Floating Holidays a Worker has in the Leave year `bounds`:
 * their Country's and Region's Holidays, each by the date it's observed
 * on and once however many fall on it, on a day of their Working week,
 * from their Start date to their Leaving date, if any, inclusive. Their
 * Legal Entity's Worked Holidays and Closures make no difference.
 */
export function floatingHolidaysCount(
  { worker, countryYears, workingWeek }: HeldHolidays,
  bounds: LeaveYearBounds,
  { startDate, leavingDate }: Employment,
): number {
  const from = startDate > bounds.start ? startDate : bounds.start;
  const to =
    leavingDate != null && leavingDate < bounds.end ? leavingDate : bounds.end;
  const dates = new Set<string>();
  for (const countryYear of countryYears) {
    if (countryYear.country !== worker.country) continue;
    for (const holiday of countryYear.holidays) {
      const applies =
        holiday.regions.length === 0 ||
        (worker.region !== null && holiday.regions.includes(worker.region));
      const date = holiday.observed ?? holiday.date;
      if (
        applies &&
        date >= from &&
        date <= to &&
        workingWeek.includes(isoWeekdayOf(date))
      ) {
        dates.add(date);
      }
    }
  }
  return dates.size;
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
