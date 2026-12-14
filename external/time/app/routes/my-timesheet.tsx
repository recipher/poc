import { useNudges } from "@poc/nudge/react-router";
import { Link, redirect } from "react-router";

import { WeekSheet } from "../components/week-sheet";
import { saveDayAction } from "../data/timesheet-actions.server";
import { timesheetDataContext } from "../data/timesheet.server";
import { weekdayShortText } from "../lib/days";
import { timesheetText } from "../lib/policies";
import { sectionPaths } from "../lib/sections";
import { myTimesheetOf, notPermitted } from "../lib/sections.server";
import {
  mondayOf,
  type Period,
  periodDays,
  periodOf,
  periodQuery,
} from "../lib/timesheet";
import { nowOn, todayContext } from "../lib/today.server";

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
  const today = context.get(todayContext);
  const period = periodOf(new URL(request.url).searchParams, today);
  const { from, to } = periodDays(period);
  const timesheets = context.get(timesheetDataContext);
  const [days, missing] = await Promise.all([
    timesheets.days(mine.workerId, from, to),
    timesheets.missingDays(mine.workerId, nowOn(today)),
  ]);
  return {
    workerId: mine.workerId,
    period,
    today,
    now: nowOn(today).toISOString(),
    days,
    missing,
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

/** My timesheet showing `period`. */
const periodHref = (period: Period) =>
  `${sectionPaths.myTimesheet}?${periodQuery(period)}`;

/**
 * My timesheet: the Worker's Week sheet, read-only when their Timesheet is
 * Off or they're Archived, under their Missing days, each opening its week. It refetches when a Nudge names the Worker
 * (ADR 0068).
 */
export default function MyTimesheet({ loaderData }: Route.ComponentProps) {
  const { workerId, period, today, now, days, missing, writable, timesheet } =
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
      {missing.length > 0 && (
        <section
          aria-labelledby="missing-days"
          className="flex flex-col gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950"
        >
          <h2 id="missing-days" className="font-medium">
            Missing
          </h2>
          <p className="text-muted-foreground">
            {missing.length === 1
              ? "1 day needs a record."
              : `${missing.length} days need a record.`}
          </p>
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {missing.map((date) => (
              <li key={date}>
                <Link
                  to={periodHref({ view: "week", monday: mondayOf(date) })}
                  className="underline"
                >
                  {weekdayShortText(date)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <WeekSheet
        days={days}
        period={period}
        today={today}
        now={now}
        writable={writable}
        periodHref={periodHref}
      />
    </main>
  );
}
