import { ArrowLeftIcon } from "@heroicons/react/20/solid";
import { Link } from "react-router";

import { useListSearch } from "../lib/search";

/** On a phone, where the Worker takes the list's place. */
export function BackToWorkers() {
  return (
    <Link
      to={{ pathname: "/", search: useListSearch() }}
      aria-label="All Workers"
      className="-ml-2 inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-muted md:hidden"
    >
      <ArrowLeftIcon aria-hidden className="size-5" />
    </Link>
  );
}
