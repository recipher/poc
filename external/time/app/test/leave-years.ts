import { leaveYearsNamed, leaveYearsOf } from "../lib/leave-year.ts";
import type { LeaveYear } from "../lib/leave-year-setting.ts";

/** A long-standing Worker's Leave years from `leaveYear`, none closed. */
export const yearsFrom = (leaveYear: LeaveYear) =>
  leaveYearsOf({ leaveYear, startDate: "2020-01-06", carryOvers: [] });

/** The one of `yearsFrom(leaveYear)` that starts in `year`. */
export const yearFrom = (leaveYear: LeaveYear, year: number) =>
  leaveYearsNamed(yearsFrom(leaveYear), year)[0]!;
