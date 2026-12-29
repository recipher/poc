import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { isRouteErrorResponse, Link, useLocation } from "react-router";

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
      <Link to="/pay-runs" className="self-start text-sm underline">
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
