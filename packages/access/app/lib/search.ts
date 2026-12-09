import { searchOf } from "@poc/ui/lib/search-string";
import { useParams, useSearchParams } from "next/navigation";

import {
  administratorsOf,
  listParams,
  type ListSearch,
  pageOf,
  searchFor,
  sizeOf,
} from "./users";

/**
 * The list's filter, search, page and size, read from the address, and as
 * the query (`?…`) that keeps them as the User selected changes.
 */
export function useListSearch(): Required<ListSearch> & { search: string } {
  const params = useSearchParams();
  const list = {
    administrators: administratorsOf(params.get("administrators")),
    q: params.get("q") ?? "",
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
  };
  return { ...list, search: searchFor(list) };
}

/**
 * The address's name for the Sign-ins tab's page, apart from the list's
 * `page`, so paging Sign-ins doesn't move the list beside them.
 */
const signInsPageParam = "sign-ins-page";

/** The Sign-ins tab's page (one-based), read from the address. */
export function useSignInsPage() {
  return pageOf(useSearchParams().get(signInsPageParam));
}

/**
 * The query (`?…`) for the Sign-ins tab's `page`: the list's search, then
 * `sign-ins-page` after it, but only past the first page.
 */
export function signInsSearchFor(list: ListSearch, page: number) {
  const params = listParams(list);
  if (page > 1) params.set(signInsPageParam, String(page));
  return searchOf(params);
}

/**
 * A User's id from the `/users/<id>` segment. Next's `useParams` gives it as
 * the address has it, encoded (`auth0%7C…`), though route handlers get it
 * decoded.
 */
export function userIdOf(segment: string) {
  return decodeURIComponent(segment);
}

/** The id of the User whose page this is, at `/users/<id>` and below. */
export function useUserId() {
  return userIdOf(useParams<{ id: string }>().id);
}

/** The id of the User selected, or undefined at `/`, beside the list. */
export function useSelectedId() {
  const segment = useParams<{ id?: string }>().id;
  return segment === undefined ? undefined : userIdOf(segment);
}
