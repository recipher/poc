import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { ShellLink } from "@poc/frame/react-router";
import { useNudges } from "@poc/nudge/react-router";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { isCountry } from "@poc/ui/lib/countries";
import { Link, useLocation } from "react-router";

import { accountDataContext } from "../data/accounts.server";
import { viewableAccount } from "../lib/account-actions.server";
import { listSearchOf, workersPageOf, workersSearchFor } from "../lib/search";

import type { Route } from "./+types/account-workers";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  await viewableAccount(context, params.id);
  const page = workersPageOf(new URL(request.url).search);
  return context
    .get(accountDataContext)
    .listAccountWorkers(params.id, { page });
}

/**
 * The Account's Workers tab, at the Account's own address: a page of the Workers who work for it, as
 * Worker's list shows them, each linked to its page in Worker through the
 * Shell. Its page is `workers-page`, which only its own Pager sets.
 *
 * It refetches on any `worker` Nudge, not just its own Workers': a change to
 * any Worker can move them into or out of this Account's list. With no
 * Workers it says so in a `note` Alert, as the Notes tab does when empty.
 */
export default function AccountWorkers({ loaderData }: Route.ComponentProps) {
  const { workers, page, pages } = loaderData;
  const { pathname, search } = useLocation();
  useNudges({ kinds: ["worker"] });

  if (workers.length === 0) {
    return (
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>No workers for this account.</AlertTitle>
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Workers" className="flex flex-col gap-1">
        {workers.map((worker) => (
          <li key={worker.id}>
            <ShellLink
              app="worker"
              to={`/workers/${worker.id}`}
              className="flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-muted"
            >
              <span className="flex min-w-0 flex-1 items-center gap-3">
                {isCountry(worker.country) && (
                  <Flag
                    country={worker.country}
                    className="h-4 w-auto shrink-0"
                  />
                )}
                <span className="flex flex-col">
                  <span className="font-medium">{worker.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {worker.role}
                  </span>
                </span>
              </span>
              <WorkerStatusBadge status={worker.status} />
            </ShellLink>
          </li>
        ))}
      </ul>
      {/* Previous and Next keep the list's search, so it doesn't reset. */}
      <Pager
        label="Workers pages"
        page={page}
        pages={pages}
        href={(to) => pathname + workersSearchFor(listSearchOf(search), to)}
        renderLink={({ href, ...props }) => (
          <Link to={href} preventScrollReset {...props} />
        )}
      />
    </div>
  );
}
