import { leaveYearsNamed, leaveYearsOf } from "../lib/leave-year.ts";
import type { LeaveYear } from "../lib/leave-year-setting.ts";

export const yearsFrom = (leaveYear: LeaveYear) =>
  leaveYearsOf({ leaveYear, startDate: "2020-01-06", carryOvers: [] });

export const yearFrom = (leaveYear: LeaveYear, year: number) =>
  leaveYearsNamed(yearsFrom(leaveYear), year)[0]!;
