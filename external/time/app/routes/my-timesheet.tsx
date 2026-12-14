import { useNudges } from "@poc/nudge/react-router";
import { redirect } from "react-router";

import { WeekSheet } from "../components/week-sheet";
import { saveDayAction } from "../data/timesheet-actions.server";
import { timesheetDataContext } from "../data/timesheet.server";
import { addDays, isIsoDate } from "../lib/days";
import { timesheetText } from "../lib/policies";
import { sectionPaths } from "../lib/sections";
import { myTimesheetOf, notPermitted } from "../lib/sections.server";
import { mondayOf } from "../lib/timesheet";
import { nowOn, todayContext } from "../lib/today.server";

import type { Route } from "./+types/my-timesheet";

/**
 * My timesheet, for the User's own Worker whose Timesheet is shown
 * (`myTimesheetOf`): the week of `?week=`, Monday to Sunday, or today's.
 * Anyone else goes to `/`, which opens the section they do have.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const mine = await myTimesheetOf(context);
  if (!mine) throw redirect("/");
  const today = context.get(todayContext);
  const asked = new URL(request.url).searchParams.get("week") ?? "";
  const monday = mondayOf(isIsoDate(asked) ? asked : today);
  const days = await context
    .get(timesheetDataContext)
    .days(mine.workerId, monday, addDays(monday, 6));
  return {
    workerId: mine.workerId,
    monday,
    today,
    now: nowOn(today).toISOString(),
    days,
    writable: mine.access.writable,
    timesheet: timesheetText(mine.access.timesheet),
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

/** `?week=` for the week from `monday`. */
const weekHref = (monday: string) =>
  `${sectionPaths.myTimesheet}?week=${monday}`;

/**
 * My timesheet: the Worker's Week sheet, read-only when their Timesheet is
 * Off or they're Archived. It refetches when a Nudge names the Worker
 * (ADR 0068).
 */
export default function MyTimesheet({ loaderData }: Route.ComponentProps) {
  const { workerId, monday, today, now, days, writable, timesheet } =
    loaderData;
  useNudges({ kinds: ["worker"], id: workerId });
  return (
    <main className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">My timesheet</h1>
        <p className="text-sm text-muted-foreground">
          {writable
            ? `${timesheet}. Click a day to record when you worked.`
            : "Your timesheet is read-only."}
        </p>
      </div>
      <WeekSheet
        days={days}
        monday={monday}
        today={today}
        now={now}
        writable={writable}
        weekHref={weekHref}
      />
    </main>
  );
}
