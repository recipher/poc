import type { EmployedDates } from "../lib/carry-overs-explained.ts";

/** Employed since long before any Leave year tested, until `leavingDate`, if any. */
export const employedTo = (
  leavingDate: string | null = null,
): EmployedDates => ({ startDate: "2020-01-01", leavingDate });
