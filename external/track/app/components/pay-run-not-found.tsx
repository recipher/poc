import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { cn } from "@poc/ui/lib/utils";
import { isRouteErrorResponse, Link, useLocation } from "react-router";

import {
  isProgress,
  searchBackToProgress,
  searchForList,
} from "../lib/pay-run-views";

/**
 * The way back to the view the Pay run was opened from: Progress, or the
 * List, which a wide screen shows beside it.
 */
export function BackToList() {
  const { search } = useLocation();
  const progress = isProgress(search);
  return (
    <Link
      to={{
        pathname: "/pay-runs",
        search: progress ? searchBackToProgress(search) : search,
      }}
      aria-label={progress ? "Back to progress" : "All pay runs"}
      className={cn(
        "-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted",
        !progress && "md:hidden",
      )}
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

export function PayRunNotFound({ error }: { error: unknown }) {
  return (
    <NotFound error={error}>
      <p className="text-sm text-muted-foreground">
        Pick a pay run from the list.
      </p>
    </NotFound>
  );
}

export function ScheduledPayRunNotFound({ error }: { error: unknown }) {
  return (
    <NotFound error={error}>
      <p className="text-sm text-muted-foreground">
        Track has no pay run for this schedule yet.
      </p>
      <Link
        to={{ pathname: "/pay-runs", search: searchForList("") }}
        className="self-start text-sm underline"
      >
        All pay runs
      </Link>
    </NotFound>
  );
}

function NotFound({
  error,
  children,
}: {
  error: unknown;
  children: React.ReactNode;
}) {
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
      {children}
    </section>
  );
}
