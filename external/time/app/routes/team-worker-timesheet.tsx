import { askFga } from "@poc/fga/react-router.server";
import { data, Link, useLocation } from "react-router";

import { MissingDays } from "../components/missing-days";
import { TimesheetExport } from "../components/timesheet-export";
import { WeekSheet } from "../components/week-sheet";
import { approverSaveDayAction } from "../data/timesheet-actions.server";
import { timesheetDataContext } from "../data/timesheet.server";
import { timeDataContext } from "../data/workers.server";
import { timesheetText } from "../lib/policies";
import { keepTeamSearch } from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";
import {
  mondayOf,
  type Period,
  periodDays,
  periodOf,
  periodQuery,
} from "../lib/timesheet";
import { nowOn, todayContext } from "../lib/today.server";

import type { Route } from "./+types/team-worker-timesheet";

/**
 * A Worker's Timesheet tab in Team, at `/team/:workerId/timesheet`: their
 * Week sheet for `?week=` or `?month=`, or today's week, and every Missing
 * day of theirs, shown by My timesheet's rule (Required or Optional, or
 * Off with days recorded). Not found for a Worker whose time the User may
 * not manage (`can_manage_time` on `worker:<id>`), that Time's Copy
 * doesn't hold, or whose Timesheet isn't shown; a 503 when FGA doesn't
 * answer. Writable only where the Worker's Timesheet is, the User decides
 * their time (`can_decide_time`) and it isn't the User's own Worker.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const { workerId } = params;
  const [manages, decides] = await askFga(context, (asker) =>
    Promise.all([
      asker.check(`worker:${workerId}`, "can_manage_time"),
      asker.check(`worker:${workerId}`, "can_decide_time"),
    ]),
  );
  if (!manages) throw data(null, { status: 404 });
  const worker = await context.get(timeDataContext).findWorker(workerId);
  if (!worker) throw data(null, { status: 404 });
  const timesheets = context.get(timesheetDataContext);
  const access = await timesheets.access(workerId);
  if (!access?.shown) throw data(null, { status: 404 });
  const today = context.get(todayContext);
  const period = periodOf(new URL(request.url).searchParams, today);
  const { from, to } = periodDays(period);
  const [days, missing, { myTime }] = await Promise.all([
    timesheets.days(workerId, from, to),
    timesheets.missingDays(workerId, nowOn(today)),
    sectionsOf(context),
  ]);
  const own = myTime === workerId;
  return {
    worker,
    own,
    period,
    today,
    now: nowOn(today).toISOString(),
    days,
    missing,
    writable: access.writable && decides && !own,
    timesheet: timesheetText(access.timesheet),
  };
}

/**
 * Saves a day of the Worker's, as `approverSaveDayAction` lets the User,
 * asked afresh: never their own.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  return approverSaveDayAction(request, context, params.workerId);
}

/**
 * The Worker's Week sheet, as My timesheet shows it, under every Missing
 * day of theirs, each opening its week, keeping Team's query, with an
 * Export of it. On the
 * User's own page it's read-only and points to My timesheet. It refetches
 * on the Worker's Nudge, which the Worker's page listens for (ADR 0068).
 */
export default function TeamWorkerTimesheet({
  loaderData,
}: Route.ComponentProps) {
  const {
    worker,
    own,
    period,
    today,
    now,
    days,
    missing,
    writable,
    timesheet,
  } = loaderData;
  const search = new URLSearchParams(keepTeamSearch(useLocation().search));
  const periodHref = (shown: Period) => {
    const params = new URLSearchParams(search);
    for (const [name, value] of new URLSearchParams(periodQuery(shown))) {
      params.set(name, value);
    }
    return `${sectionPaths.team}/${worker.id}/timesheet?${params}`;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        {own ? (
          <p className="rounded-md border bg-muted/40 p-3 text-sm">
            This is you. Your timesheet isn’t yours to keep here: another
            Approver does that. Record your own days on{" "}
            <Link
              to={`${sectionPaths.myTimesheet}?${periodQuery(period)}`}
              className="font-medium underline"
            >
              My timesheet
            </Link>
            .
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {writable
              ? `${timesheet}. Click a day to record or correct when ${worker.name} worked.`
              : `${worker.name}’s timesheet is read-only.`}
          </p>
        )}
        <TimesheetExport of={{ worker: worker.id }} today={today} />
      </div>
      <MissingDays
        missing={missing}
        hrefOf={(date) => periodHref({ view: "week", monday: mondayOf(date) })}
      />
      <WeekSheet
        days={days}
        period={period}
        today={today}
        now={now}
        writable={writable}
        periodHref={periodHref}
      />
    </div>
  );
}
