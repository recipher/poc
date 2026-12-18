import { findLeaveRequests } from "./find-leave-requests.ts";
import { findTeamLeave } from "./find-team-leave.ts";
import { getMyTimeOff } from "./get-my-time-off.ts";
import { getMyWorkingDays } from "./get-my-working-days.ts";
import { getWorkerLeave } from "./get-worker-leave.ts";
import { requestLeave } from "./request-leave.ts";

/** The Tools Time offers the Assistant, one file each beside this one. */
export const timeTools = [
  getMyTimeOff,
  getMyWorkingDays,
  findTeamLeave,
  findLeaveRequests,
  getWorkerLeave,
  requestLeave,
];
