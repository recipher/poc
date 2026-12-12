import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { useOneRecord } from "@poc/chrome/one-record";
import { viewableRecord } from "@poc/fga/react-router.server";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { ProfileSplit } from "@poc/ui/components/profile-split";
import {
  type RecordIdentity,
  RecordHeader,
} from "@poc/ui/components/record-header";
import { RecordProfile } from "@poc/ui/components/record-profile";
import { data, Link } from "react-router";

import { timeDataContext } from "../data/workers.server";
import { useListSearch } from "../lib/search";

import type { Route } from "./+types/worker";

/**
 * A Worker's page, for now only their name until the Worker's page lands.
 * Not found for a Worker the User may not view (`can_view` on
 * `worker:<id>`), or that Time's Copy doesn't hold; a 503 when FGA doesn't
 * answer. An Archived Worker's page opens.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await viewableRecord(context, `worker:${params.id}`);
  const worker = await context.get(timeDataContext).findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  return { worker };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Worker" }];
}

/**
 * The Worker beside the list, with a link back to it on a small screen, or,
 * when they're the only Worker the User may view, in the profile split.
 */
export default function Worker({ loaderData }: Route.ComponentProps) {
  const { worker } = loaderData;
  const search = useListSearch();
  const identity: RecordIdentity = {
    title: worker.name,
    badges: worker.archived && <ArchivedBadge />,
    details: [],
  };

  if (useOneRecord()) {
    return (
      <ProfileSplit label="Worker" profile={<RecordProfile {...identity} />}>
        {null}
      </ProfileSplit>
    );
  }
  return (
    <article className="flex flex-col gap-4">
      <Link
        to={{ pathname: "/", search }}
        aria-label="All workers"
        className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
      >
        <ArrowLeftIcon aria-hidden className="size-5" />
      </Link>
      <RecordHeader {...identity} />
    </article>
  );
}
