import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { useId, type ReactNode } from "react";
import { isRouteErrorResponse, Link, type To } from "react-router";

/** Back to a section's list, below `md`, where it isn't beside the page. */
export function BackToList({ to, label }: { to: To; label: string }) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

/**
 * A route's error boundary for an unknown record, a 404: `heading`, beside
 * the list, with `back`, the link back to it, and `hint`, what to do
 * instead. Anything else goes to the root's.
 */
export function NotFoundBesideList({
  error,
  back,
  heading,
  hint,
}: {
  error: unknown;
  back: ReactNode;
  heading: string;
  hint: string;
}) {
  const headingId = useId();
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <div className="flex items-start gap-1">
        {back}
        <h2 id={headingId} className="text-xl leading-9 font-semibold">
          {heading}
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">{hint}</p>
    </section>
  );
}
