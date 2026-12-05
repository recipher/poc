import { PencilIcon } from "@heroicons/react/16/solid";
import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { Button } from "@poc/ui/components/button";
import { CountryWithFlag } from "@poc/ui/components/country-with-flag";
import { data, Link, useLocation } from "react-router";

import { StatusBadge } from "../components/status-badge";
import { workerDataContext } from "../data/workers.server";
import { formatDate } from "../lib/format";

import type { Route } from "./+types/worker";

export async function loader({ params, context }: Route.LoaderArgs) {
  const worker = await context.get(workerDataContext).findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  return { worker };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData?.worker.name ?? "Workers" }];
}

export default function Worker({ loaderData }: Route.ComponentProps) {
  const { worker } = loaderData;
  const { search } = useLocation();

  return (
    <article className="flex flex-col gap-4">
      <Link
        to={{ pathname: "/", search }}
        aria-label="All workers"
        className="-ml-2 inline-flex size-9 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
      >
        <ArrowLeftIcon aria-hidden className="size-5" />
      </Link>
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold">{worker.name}</h2>
          <p className="text-sm text-muted-foreground">{worker.role}</p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link to={{ pathname: `/workers/${worker.id}/edit`, search }}>
            <PencilIcon aria-hidden className="size-4" />
            Edit
          </Link>
        </Button>
      </header>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          <StatusBadge status={worker.status} />
        </dd>
        <dt className="text-muted-foreground">Location</dt>
        <dd>{worker.location}</dd>
        <dt className="text-muted-foreground">Country</dt>
        <dd>
          <CountryWithFlag country={worker.country} />
        </dd>
        <dt className="text-muted-foreground">Email</dt>
        <dd>
          <a href={`mailto:${worker.email}`} className="underline">
            {worker.email}
          </a>
        </dd>
        <dt className="text-muted-foreground">Started</dt>
        <dd>{formatDate(worker.startDate)}</dd>
      </dl>
      {/* Far enough down that opening `#notes` has to scroll to it. */}
      <section id="notes" className="mt-[150vh]">
        <h3 className="text-lg font-semibold">Notes</h3>
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      </section>
    </article>
  );
}
