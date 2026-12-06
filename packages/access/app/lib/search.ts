import { useParams, useSearchParams } from "next/navigation";

import { type ListSearch, pageOf, searchFor, sizeOf } from "./users";

/**
 * The list's search, page and size, read from the address, and as the
 * query (`?…`) that keeps them as the User selected changes.
 */
export function useListSearch(): ListSearch & { search: string } {
  const params = useSearchParams();
  const list = {
    q: params.get("q") ?? "",
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
  };
  return { ...list, search: searchFor(list) };
}

/**
 * A User's id from the `/users/<id>` segment. Next's `useParams` gives it as
 * the address has it, encoded (`auth0%7C…`), though route handlers get it
 * decoded.
 */
export function userIdOf(segment: string) {
  return decodeURIComponent(segment);
}

/** The id of the User selected, or undefined at `/`, beside the list. */
export function useSelectedId() {
  const segment = useParams<{ id?: string }>().id;
  return segment === undefined ? undefined : userIdOf(segment);
}
