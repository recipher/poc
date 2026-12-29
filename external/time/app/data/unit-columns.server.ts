import type { LeaveYearUnit } from "../lib/policies.ts";
import { heldInMinutes } from "../lib/unit-facts.ts";

export const inDaysColumn = (
  unit: LeaveYearUnit,
  value: number | null | undefined,
) => (value == null || heldInMinutes(unit) ? null : String(value));

export const inMinutesColumn = (
  unit: LeaveYearUnit,
  value: number | null | undefined,
) => (value == null || !heldInMinutes(unit) ? null : value);

export const amountFromColumns = (
  unit: LeaveYearUnit,
  days: string | null,
  minutes: number | null,
): number | null =>
  heldInMinutes(unit) ? minutes : days === null ? null : Number(days);
