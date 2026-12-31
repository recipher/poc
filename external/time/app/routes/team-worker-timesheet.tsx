import { askFga } from "@poc/fga/react-router.server";
import { data, Link, useLocation } from "react-router";

import { MissingDays } from "../components/missing-days";
import { TimesheetExport } from "../components/timesheet-export";
import { WeekSheet } from "../components/week-sheet";
import { approverSaveDayAction } from "../data/timesheet-actions.server";
import { timesheetDataContext } from "../data/timesheet.server";
import { timeDataContext } from "../data/workers.server";
import { deciderOf, timeAccessOf } from "../lib/decider";
import { keepTeamSearch } from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { sectionsOf } from "../lib/sections.server";
import { mondayOf, type Period, periodQuery } from "../lib/timesheet";
import { weekSheetOf } from "../lib/week-sheet.server";

import type { Route } from "./+types/team-worker-timesheet";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const { workerId } = params;
  const { manages, decides } = await askFga(context, (asker) =>
    timeAccessOf(asker, workerId),
  );
  if (!manages) throw data(null, { status: 404 });
  const worker = await context.get(timeDataContext).findWorker(workerId);
  if (!worker) throw data(null, { status: 404 });
  const access = await context.get(timesheetDataContext).access(workerId);
  if (!access?.shown) throw data(null, { status: 404 });
  const [sheet, { myTime }] = await Promise.all([
    weekSheetOf(request, context, workerId, access),
    sectionsOf(context),
  ]);
  const own = myTime === workerId;
  return {
    worker,
    own,
    ...sheet,
    writable: access.writable && deciderOf({ decides }, own) === "decide",
  };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  return approverSaveDayAction(request, context, params.workerId);
}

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
            This is you. Your Timesheet isn’t yours to keep here: another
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
              : `${worker.name}’s Timesheet is read-only.`}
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
