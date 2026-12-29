import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { useId, type ReactNode } from "react";
import { isRouteErrorResponse, Link, type To } from "react-router";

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
