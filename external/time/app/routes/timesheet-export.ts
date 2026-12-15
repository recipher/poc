import { askFga } from "@poc/fga/react-router.server";
import { data } from "react-router";

import { timesheetDataContext } from "../data/timesheet.server";
import { timeDataContext } from "../data/workers.server";
import { sectionsOf } from "../lib/sections.server";
import { csvOf, exportRangeOf } from "../lib/timesheet-export";
import { nowOn, todayContext } from "../lib/today.server";

import type { Route } from "./+types/timesheet-export";

/** A name as a file name's part: "Íñigo Fernández" as `inigo-fernandez`. */
const slugOf = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * `/timesheet-export?worker=<id>&from=<date>&to=<date>`: a **Timesheet
 * export** of one Worker, a CSV built on the spot and not logged, To capped
 * at today. For anyone who may see that Timesheet, while it shows
 * (Required or Optional, or Off with days recorded): the Worker themself,
 * as My timesheet, or a User who manages their time (`can_manage_time`),
 * as the Timesheet tab in Team, Archived Workers and leavers included.
 * Not found for anyone else, or a Worker Time doesn't hold; a Bad request
 * for dates that aren't, or From after To.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const search = new URL(request.url).searchParams;
  const workerId = search.get("worker") ?? "";
  const worker = await context.get(timeDataContext).findWorker(workerId);
  if (!worker) throw data(null, { status: 404 });
  const { myTime } = await sectionsOf(context);
  const sees =
    myTime === workerId ||
    (await askFga(context, (asker) =>
      asker.check(`worker:${workerId}`, "can_manage_time"),
    ));
  if (!sees) throw data(null, { status: 404 });
  const timesheets = context.get(timesheetDataContext);
  const access = await timesheets.access(workerId);
  if (!access?.shown) throw data(null, { status: 404 });

  const today = context.get(todayContext);
  const range = exportRangeOf(search, today);
  if (!range) throw data(null, { status: 400 });
  const rows = await timesheets.exportRows(
    { workerId, ...range },
    nowOn(today),
  );
  const file = `timesheet-${slugOf(worker.name)}-${range.from}-to-${range.to}.csv`;
  // A byte-order mark, so a spreadsheet reads the names as UTF-8.
  return new Response(`\uFEFF${csvOf(rows)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
}
