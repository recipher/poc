import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { isRouteErrorResponse, Link } from "react-router";

import { useListSearch } from "../lib/search";

/** Back to the list, below `md`, where the list isn't beside the page. */
export function BackToList() {
  const search = useListSearch();
  return (
    <Link
      to={{ pathname: "/entities", search }}
      aria-label="All legal entities"
      className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center self-start rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}

/**
 * A route's error boundary for an unknown Legal Entity, a 404: not found,
 * beside the list. Anything else goes to the root's.
 */
export function LegalEntityNotFound({ error }: { error: unknown }) {
  if (!isRouteErrorResponse(error) || error.status !== 404) throw error;
  return (
    <section
      aria-labelledby="legal-entity-not-found"
      className="flex flex-col gap-4"
    >
      <div className="flex items-start gap-1">
        <BackToList />
        <h2
          id="legal-entity-not-found"
          className="text-xl leading-9 font-semibold"
        >
          Legal entity not found
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">
        Pick a legal entity from the list.
      </p>
    </section>
  );
}
