import { useNudges } from "@poc/nudge/react-router";
import { redirect } from "react-router";

import { MissingDays } from "../components/missing-days";
import { TimesheetExport } from "../components/timesheet-export";
import { WeekSheet } from "../components/week-sheet";
import { saveDayAction } from "../data/timesheet-actions.server";
import { sectionPaths } from "../lib/sections";
import { myTimesheetOf, notPermitted } from "../lib/sections.server";
import { mondayOf, type Period, periodQuery } from "../lib/timesheet";
import { weekSheetOf } from "../lib/week-sheet.server";
import { TimeHeader } from "../components/time-header";

import type { Route } from "./+types/my-timesheet";

/**
 * My timesheet, for the User's own Worker whose Timesheet is shown
 * (`myTimesheetOf`): the month of `?month=`, or the week of `?week=`,
 * Monday to Sunday, or today's.
 * Anyone else goes to `/`, which opens the section they do have.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const mine = await myTimesheetOf(context);
  if (!mine) throw redirect("/");
  return {
    workerId: mine.workerId,
    ...(await weekSheetOf(request, context, mine.workerId, mine.access)),
    writable: mine.access.writable,
  };
}

/**
 * Saves the day the Week sheet's open row sends, for the User's own Worker
 * alone, and only while their Timesheet is shown.
 */
export async function action({ request, context }: Route.ActionArgs) {
  const mine = await myTimesheetOf(context);
  if (!mine) notPermitted();
  return saveDayAction(request, context, mine.workerId);
}

export function meta() {
  return [{ title: "My timesheet" }];
}

/** My timesheet showing `period`. */
const periodHref = (period: Period) =>
  `${sectionPaths.myTimesheet}?${periodQuery(period)}`;

/**
 * My timesheet: the Worker's Week sheet, read-only when their Timesheet is
 * Off or they're Archived, under their Missing days, each opening its
 * week, with an Export of it. It refetches when a Nudge names the Worker
 * (ADR 0068).
 */
export default function MyTimesheet({ loaderData }: Route.ComponentProps) {
  const { workerId, period, today, now, days, missing, writable, timesheet } =
    loaderData;
  useNudges({ kinds: ["worker"], id: workerId });
  return (
    <>
      <TimeHeader />
      <main className="flex flex-col gap-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            {writable
              ? `${timesheet}. Click a day to record when you worked.`
              : "Your timesheet is read-only."}
          </p>
          <TimesheetExport of={{ worker: workerId }} today={today} />
        </div>
        <MissingDays
          missing={missing}
          hrefOf={(date) =>
            periodHref({ view: "week", monday: mondayOf(date) })
          }
        />
        <WeekSheet
          days={days}
          period={period}
          today={today}
          now={now}
          writable={writable}
          periodHref={periodHref}
        />
      </main>
    </>
  );
}
