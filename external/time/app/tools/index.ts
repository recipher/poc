import { getMyTimeOff } from "./get-my-time-off.ts";
import { getMyWorkingDays } from "./get-my-working-days.ts";

/** The Tools Time offers the Assistant, one file each beside this one. */
export const timeTools = [getMyTimeOff, getMyWorkingDays];
