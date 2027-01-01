import { ArrowTopRightOnSquareIcon } from "@heroicons/react/16/solid";
import { askFga } from "@poc/fga/react-router.server";
import { ShellLink } from "@poc/frame/react-router";
import { useNudges } from "@poc/nudge/react-router";
import { BackLink } from "@poc/ui/patterns/back-link";
import { RecordHeader } from "@poc/ui/patterns/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { data, Link, Outlet, useLocation } from "react-router";

import { WorkerNotFound } from "../components/not-found";
import { workerIdentity } from "../components/worker-identity";
import { timesheetDataContext } from "../data/timesheet.server";
import { timeDataContext } from "../data/workers.server";
import { keepTeamSearch } from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { workerLinks } from "../lib/worker-links.server";

import type { Route } from "./+types/team-worker";

export async function loader({ params, context }: Route.LoaderArgs) {
  const { workerId } = params;
  const manages = await askFga(context, (asker) =>
    asker.check(`worker:${workerId}`, "can_manage_time"),
  );
  if (!manages) throw data(null, { status: 404 });
  const worker = await context.get(timeDataContext).findWorker(workerId);
  if (!worker) throw data(null, { status: 404 });
  const [links, timesheet] = await Promise.all([
    workerLinks(context, worker),
    context.get(timesheetDataContext).access(workerId),
  ]);
  return { worker, links, timesheet: timesheet?.shown ?? false };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Worker" }];
}

/**
 * The Worker's header, with Open in Worker, above their tabs, each at its own address keeping
 * Team's query: Time off, which the page's own address shows too,
 * Timesheet, while theirs is shown, and Working pattern.
 */
export default function TeamWorker({ loaderData }: Route.ComponentProps) {
  const { worker, links, timesheet } = loaderData;
  // Their request arriving, or decided elsewhere (ADR 0068).
  useNudges({ kinds: ["worker"], id: worker.id });
  const { pathname, search: query } = useLocation();
  const search = keepTeamSearch(query);
  const page = `${sectionPaths.team}/${worker.id}`;
  const timesheetPath = `${page}/timesheet`;
  const onTimesheet = pathname === timesheetPath;
  const patternPath = `${page}/working-pattern`;
  const onPattern = pathname === patternPath;

  return (
    <article className="flex flex-col gap-6">
      {/* Beside the list, in this page's place until a Worker is open. A
          phone's own way back is the list's. */}
      <div className="max-md:hidden">
        <BackLink
          place="Who’s off"
          renderLink={(props) => (
            <Link to={{ pathname: sectionPaths.team, search }} {...props} />
          )}
        />
      </div>
      <RecordHeader
        {...workerIdentity(worker, links)}
        // ADR 0013: a link into another App needs no Check; Worker's own
        // gate answers.
        actions={
          <ShellLink
            app="worker"
            to={`/workers/${worker.id}`}
            className="inline-flex shrink-0 items-center gap-1 text-sm underline"
          >
            Open in Worker
            <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
          </ShellLink>
        }
      />
      <TabBar
        label="Worker"
        tabs={[
          // Every other address under the page is Time off's.
          {
            label: "Time off",
            href: `${page}/time-off${search}`,
            current: !onTimesheet && !onPattern,
          },
          ...(timesheet
            ? [
                {
                  label: "Timesheet",
                  href: `${timesheetPath}${search}`,
                  current: onTimesheet,
                },
              ]
            : []),
          {
            label: "Working pattern",
            href: `${patternPath}${search}`,
            current: onPattern,
          },
        ]}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </article>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <WorkerNotFound error={error} />;
}
