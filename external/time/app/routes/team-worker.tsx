import { ArrowTopRightOnSquareIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { askFga } from "@poc/fga/react-router.server";
import { ShellLink } from "@poc/frame/react-router";
import { useNudges } from "@poc/nudge/react-router";
import { RecordHeader } from "@poc/ui/components/record-header";
import { TabBar } from "@poc/ui/components/tab-bar";
import { data, Link, Outlet, useLocation } from "react-router";

import { workerIdentity } from "../components/worker-identity";
import { timeDataContext } from "../data/workers.server";
import { keepTeamSearch } from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { workerLinks } from "../lib/worker-links.server";

import type { Route } from "./+types/team-worker";

/**
 * A Worker's page in Team: their header, and the links in it. Not found
 * for a Worker whose time the User may not manage (`can_manage_time` on
 * `worker:<id>`), or that Time's Copy doesn't hold; a 503 when FGA doesn't
 * answer. An Archived Worker's page opens.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const { workerId } = params;
  const manages = await askFga(context, (asker) =>
    asker.check(`worker:${workerId}`, "can_manage_time"),
  );
  if (!manages) throw data(null, { status: 404 });
  const worker = await context.get(timeDataContext).findWorker(workerId);
  if (!worker) throw data(null, { status: 404 });
  return { worker, links: await workerLinks(context, worker) };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Worker" }];
}

/**
 * The Worker's header, with a way back to Team's list keeping its search,
 * and Open in Worker, above their tabs, each at its own address keeping
 * Team's query: Time off, which the page's own address shows too.
 */
export default function TeamWorker({ loaderData }: Route.ComponentProps) {
  const { worker, links } = loaderData;
  // Their request arriving, or decided elsewhere (ADR 0068).
  useNudges({ kinds: ["worker"], id: worker.id });
  const search = keepTeamSearch(useLocation().search);
  const page = `${sectionPaths.team}/${worker.id}`;

  return (
    <article className="flex flex-col gap-6">
      <RecordHeader
        {...workerIdentity(worker, links)}
        back={
          <Link
            to={{ pathname: sectionPaths.team, search }}
            aria-label="Back to Team"
            className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-muted"
          >
            <ArrowLeftIcon aria-hidden className="size-5" />
          </Link>
        }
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
          // The only tab, so every address under the page is its.
          {
            label: "Time off",
            href: `${page}/time-off${search}`,
            current: true,
          },
        ]}
        renderLink={({ href, ...props }) => <Link to={href} {...props} />}
      />
      <Outlet />
    </article>
  );
}
