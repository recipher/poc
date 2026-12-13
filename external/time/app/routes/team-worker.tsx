import { ArrowTopRightOnSquareIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { askFga } from "@poc/fga/react-router.server";
import { ShellLink } from "@poc/frame/react-router";
import { RecordHeader } from "@poc/ui/components/record-header";
import { data, Link, useLocation } from "react-router";

import { workerIdentity } from "../components/worker-identity";
import { timeDataContext } from "../data/workers.server";
import { keepTeamSearch } from "../lib/search";
import { sectionPaths } from "../lib/sections";
import { workerLinks } from "../lib/worker-links.server";

import type { Route } from "./+types/team-worker";

/**
 * A Worker's page in Team, for the Leave year `:year` starts in: Not found
 * for a Worker whose time the User may not manage (`can_manage_time` on
 * `worker:<id>`), or that Time's Copy doesn't hold; a 503 when FGA doesn't
 * answer. An Archived Worker's page opens.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const manages = await askFga(context, (asker) =>
    asker.check(`worker:${params.workerId}`, "can_manage_time"),
  );
  if (!manages) throw data(null, { status: 404 });
  const worker = await context.get(timeDataContext).findWorker(params.workerId);
  if (!worker) throw data(null, { status: 404 });
  return { worker, links: await workerLinks(context, worker) };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Worker" }];
}

/**
 * The Worker's header, with a way back to Team's list keeping its search,
 * and Open in Worker. Their time comes under it.
 */
export default function TeamWorker({ loaderData }: Route.ComponentProps) {
  const { worker, links } = loaderData;
  const search = keepTeamSearch(useLocation().search);
  return (
    <article className="flex flex-col gap-4">
      <Link
        to={{ pathname: sectionPaths.team, search }}
        aria-label="Back to Team"
        className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted"
      >
        <ArrowLeftIcon aria-hidden className="size-5" />
      </Link>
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
    </article>
  );
}
