import { askFga } from "@poc/fga/react-router.server";
import { data } from "react-router";

import { timesheetDataContext } from "../data/timesheet.server";
import { timeDataContext } from "../data/workers.server";
import { sectionsOf } from "../lib/sections.server";
import { csvOf, exportRangeOf, type ExportRow } from "../lib/timesheet-export";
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

/** The export as a CSV file named `file`, with a byte-order mark, so a spreadsheet reads the names as UTF-8. */
const csvResponse = (rows: ExportRow[], file: string) =>
  new Response(`\uFEFF${csvOf(rows)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });

/**
 * A **Timesheet export**, a CSV built on the spot and not logged, To
 * capped at today, of one Worker or of one Account's Workers:
 *
 * - `/timesheet-export?worker=<id>&from=<date>&to=<date>`: one Worker's,
 *   for anyone who may see that Timesheet, while it shows (Required or
 *   Optional, or Off with days recorded): the Worker themself, as My
 *   timesheet, or a User who manages their time (`can_manage_time`), as
 *   the Timesheet tab in Team, Archived Workers and leavers included.
 * - `/timesheet-export?account=<id>&from=<date>&to=<date>`: an Account's,
 *   from Team's list, for a User with Team who manages the time of any of
 *   its Workers: each of those with a row in the range, whatever their
 *   Timesheet is now, Archived Workers and leavers included.
 *
 * Not found for anyone else, or a Worker or Account Time doesn't hold; a
 * Bad request for dates that aren't, or From after To.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const search = new URL(request.url).searchParams;
  const accountId = search.get("account");
  if (accountId !== null) return accountExport(accountId, search, context);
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
  return csvResponse(
    rows,
    `timesheet-${slugOf(worker.name)}-${range.from}-to-${range.to}.csv`,
  );
}

/** An Account's export, as `loader` says. */
async function accountExport(
  accountId: string,
  search: URLSearchParams,
  context: Route.LoaderArgs["context"],
) {
  const { team, managed } = await sectionsOf(context);
  if (!team) throw data(null, { status: 404 });
  const today = context.get(todayContext);
  const range = exportRangeOf(search, today);
  // Bad dates are refused only once the Account is known to be the User's:
  // until then, read today alone.
  const exported = await context
    .get(timesheetDataContext)
    .accountExportRows(
      { accountId, managed, ...(range ?? { from: today, to: today }) },
      nowOn(today),
    );
  if (!exported || exported.workers === 0) throw data(null, { status: 404 });
  if (!range) throw data(null, { status: 400 });
  return csvResponse(
    exported.rows,
    `timesheet-${slugOf(exported.name)}-${range.from}-to-${range.to}.csv`,
  );
}
