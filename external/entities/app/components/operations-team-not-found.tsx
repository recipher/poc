import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { isRouteErrorResponse, Link } from "react-router";

import {
  operationsTeamsPath,
  useOperationsTeamSearch,
} from "../lib/operations-team-search";

/**
 * Back to the Operations teams list, below `md`, where the list isn't
 * beside the page.
 */
export function BackToOperationsTeams() {
  const search = useOperationsTeamSearch();
  return (
    <Link
      to={{ pathname: operationsTeamsPath, search }}
      aria-label="All operations teams"
      className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

/**
 * A route's error boundary for an unknown Operations team, a 404: not
 * found, beside the list. Anything else goes to the root's.
 */
export function OperationsTeamNotFound({ error }: { error: unknown }) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="operations-team-not-found"
      className="flex flex-col gap-4"
    >
      <div className="flex items-start gap-1">
        <BackToOperationsTeams />
        <h2
          id="operations-team-not-found"
          className="text-xl leading-9 font-semibold"
        >
          Operations team not found
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Pick an operations team from the list.
      </p>
    </section>
  );
}
