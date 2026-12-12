import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { isRouteErrorResponse, Link } from "react-router";

import { useScheduleSearch } from "../lib/schedule-search";

/**
 * Back to the Schedules list, below `md`, where the list isn't beside the
 * page.
 */
export function BackToSchedules() {
  const search = useScheduleSearch();
  return (
    <Link
      to={{ pathname: "/schedules", search }}
      aria-label="All pay groups"
      className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

/**
 * A route's error boundary for an unknown Pay group, a 404: not found,
 * beside the Schedules list. Anything else goes to the root's.
 */
export function SchedulePayGroupNotFound({ error }: { error: unknown }) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="pay-group-not-found"
      className="flex flex-col gap-4"
    >
      <div className="flex items-start gap-1">
        <BackToSchedules />
        <h2
          id="pay-group-not-found"
          className="text-xl leading-9 font-semibold"
        >
          Pay group not found
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Pick a pay group from the list.
      </p>
    </section>
  );
}
