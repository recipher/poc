import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { isRouteErrorResponse, Link, useLocation } from "react-router";

export function BackToPayGroups() {
  const { search } = useLocation();
  return (
    <Link
      to={{ pathname: "/pay-groups", search }}
      aria-label="All Pay groups"
      className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

export function PayGroupNotFound({ error }: { error: unknown }) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="pay-group-not-found"
      className="flex flex-col gap-4"
    >
      <div className="flex items-start gap-1">
        <BackToPayGroups />
        <h2
          id="pay-group-not-found"
          className="text-xl leading-9 font-semibold"
        >
          Pay group not found
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Pick a Pay group from the list.
      </p>
    </section>
  );
}
