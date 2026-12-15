// What My timesheet and the Timesheet tab in Team both load of a Worker's
// Timesheet, once each has found who may see it.
import type { RouterContextProvider } from "react-router";

import {
  type TimesheetAccess,
  timesheetDataContext,
} from "../data/timesheet.server";
import { timesheetText } from "./policies";
import { periodDays, periodOf } from "./timesheet";
import { nowOn, todayContext } from "./today.server";

/**
 * The Week sheet of the Worker with `workerId`, whose Timesheet is as
 * `access` says, for the period `request` asks (`?week=` or `?month=`, or
 * today's week): its days, every Missing day of theirs, today and the
 * server's now, which a row asks the Correction line by, and their
 * Timesheet in words.
 */
export async function weekSheetOf(
  request: Request,
  context: Readonly<RouterContextProvider>,
  workerId: string,
  access: TimesheetAccess,
) {
  const today = context.get(todayContext);
  const now = nowOn(today);
  const period = periodOf(new URL(request.url).searchParams, today);
  const { from, to } = periodDays(period);
  const timesheets = context.get(timesheetDataContext);
  const [days, missing] = await Promise.all([
    timesheets.days(workerId, from, to),
    timesheets.missingDays(workerId, now),
  ]);
  return {
    period,
    today,
    now: now.toISOString(),
    days,
    missing,
    timesheet: timesheetText(access.timesheet),
  };
}
