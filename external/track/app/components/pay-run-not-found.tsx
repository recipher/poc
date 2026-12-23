import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { isRouteErrorResponse, Link, useLocation } from "react-router";

/** Back to the list, below `md`, where the list isn't beside the page. */
export function BackToList() {
  const { search } = useLocation();
  return (
    <Link
      to={{ pathname: "/pay-runs", search }}
      aria-label="All pay runs"
      className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

/**
 * A route's error boundary for a Pay run Track doesn't hold, or the User
 * may not see, a 404: not found, beside the list, saying nothing of which.
 * Anything else goes to the root's.
 */
export function PayRunNotFound({ error }: { error: unknown }) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="pay-run-not-found"
      className="flex flex-col gap-4"
    >
      <div className="flex items-start gap-1">
        <BackToList />
        <h2 id="pay-run-not-found" className="text-xl leading-9 font-semibold">
          Pay run not found
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Pick a pay run from the list.
      </p>
    </section>
  );
}
