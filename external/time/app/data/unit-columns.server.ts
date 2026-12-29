// An amount in the unit its row is in (ADR 0086), as a pair of columns
// holds it: whole and half days in a numeric column, read as a string, or
// whole minutes in an integer one, the other null.
import type { LeaveYearUnit } from "../lib/policies.ts";
import { heldInMinutes } from "../lib/unit-facts.ts";

/** Writes `value` into the days column, in `unit`: none in hours or when not given. */
export const inDaysColumn = (
  unit: LeaveYearUnit,
  value: number | null | undefined,
) => (value == null || heldInMinutes(unit) ? null : String(value));

/** Writes `value` into the minutes column, in `unit`: none in days or when not given. */
export const inMinutesColumn = (
  unit: LeaveYearUnit,
  value: number | null | undefined,
) => (value == null || !heldInMinutes(unit) ? null : value);

/** Reads an amount back from the columns of a row in `unit`: in hours, its minutes. */
export const amountFromColumns = (
  unit: LeaveYearUnit,
  days: string | null,
  minutes: number | null,
): number | null =>
  heldInMinutes(unit) ? minutes : days === null ? null : Number(days);
