import { ArrowTopRightOnSquareIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { useOneRecord } from "@poc/chrome/one-record";
import { viewableRecord } from "@poc/fga/react-router.server";
import { ShellLink } from "@poc/frame/react-router";
import { ProfileSplit } from "@poc/ui/components/profile-split";
import { RecordHeader } from "@poc/ui/components/record-header";
import { RecordProfile } from "@poc/ui/components/record-profile";
import { data, Link } from "react-router";

import { WhatsComing } from "../components/whats-coming";
import { workerIdentity } from "../components/worker-identity";
import { timeDataContext } from "../data/workers.server";
import { workerLinks } from "../lib/worker-links.server";
import { useListSearch } from "../lib/search";

import type { Route } from "./+types/worker";

/**
 * A Worker's page: Not found for a Worker the User may not view (`can_view`
 * on `worker:<id>`), or that Time's Copy doesn't hold; a 503 when FGA
 * doesn't answer. An Archived Worker's page opens. Which header links the
 * User may follow come from one BatchCheck (`workerLinks`).
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await viewableRecord(context, `worker:${params.id}`);
  const worker = await context.get(timeDataContext).findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  return { worker, links: await workerLinks(context, worker) };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Worker" }];
}

/**
 * The Worker's read-only header, with Open in Worker, above what Time will
 * hold: beside the list, with a link back to it below `md`, or, when
 * they're the only Worker the User may view, in the profile split.
 */
export default function Worker({ loaderData }: Route.ComponentProps) {
  const { worker, links } = loaderData;
  const search = useListSearch();
  const identity = {
    ...workerIdentity(worker, links),
    // ADR 0013: a link into another App needs no Check; Worker's own gate
    // answers.
    actions: (
      <ShellLink
        app="worker"
        to={`/workers/${worker.id}`}
        className="inline-flex shrink-0 items-center gap-1 text-sm underline"
      >
        Open in Worker
        <ArrowTopRightOnSquareIcon aria-hidden className="size-4" />
      </ShellLink>
    ),
  };

  if (useOneRecord()) {
    return (
      <ProfileSplit label="Worker" profile={<RecordProfile {...identity} />}>
        <WhatsComing />
      </ProfileSplit>
    );
  }
  return (
    <article className="flex flex-col gap-4">
      <Link
        to={{ pathname: "/workers", search }}
        aria-label="All workers"
        className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
      >
        <ArrowLeftIcon aria-hidden className="size-5" />
      </Link>
      <RecordHeader {...identity} />
      <WhatsComing />
    </article>
  );
}
