import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { isRouteErrorResponse, Link } from "react-router";

import { useMilestoneSetSearch } from "../lib/milestone-set-search";

/**
 * Back to the Milestone sets list, below `md`, where the list isn't beside
 * the page.
 */
export function BackToMilestoneSets() {
  const search = useMilestoneSetSearch();
  return (
    <Link
      to={{ pathname: "/milestones", search }}
      aria-label="All milestone sets"
      className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

/**
 * A route's error boundary for an unknown Milestone set, a 404: not found,
 * beside the list. Anything else goes to the root's.
 */
export function MilestoneSetNotFound({ error }: { error: unknown }) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="milestone-set-not-found"
      className="flex flex-col gap-4"
    >
      <div className="flex items-start gap-1">
        <BackToMilestoneSets />
        <h2
          id="milestone-set-not-found"
          className="text-xl leading-9 font-semibold"
        >
          Milestone set not found
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Pick a milestone set from the list.
      </p>
    </section>
  );
}
