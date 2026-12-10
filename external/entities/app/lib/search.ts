import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

import type { BelongsTo } from "../data/legal-entities.server";

/**
 * What the list shows: page `page`, `size` to a page, of the Legal Entities
 * matching `query`, Archived or in use, belonging to `belongsTo` (`internal`,
 * or an Account's id), or to anyone when it's `undefined`.
 */
export interface ListSearch {
  query: string;
  archived: boolean;
  page: number;
  size: number;
  belongsTo: BelongsTo | undefined;
}

/** A ULID, as an Account's id is. */
const ulid = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/**
 * `value` as a `belongsTo`: `internal`, or something shaped like an Account's
 * id, which the list then checks it knows. Anything else is All.
 */
function belongsToOf(value: string | null): BelongsTo | undefined {
  if (value === "internal") return value;
  return value !== null && ulid.test(value) ? value : undefined;
}

/**
 * The list's search: `?q=…` for a query, `archived` for the Archived Legal
 * Entities, `page=N` for a page after the first, `size=N` for other than
 * `pageSize` to a page, and `belongs-to=internal` or `belongs-to=<Account id>` for
 * whom they belong to. Nothing for the first page of every Legal Entity in
 * use.
 */
export function searchFor(list: ListSearch) {
  return searchOf(listParams(list));
}

/** The list's search as params, in the order `searchFor` writes them. */
function listParams({ query, archived, page, size, belongsTo }: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (archived) params.set("archived", "");
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  if (belongsTo !== undefined) params.set("belongs-to", belongsTo);
  return params;
}

/** The list's search in a URL's search string. */
export function listSearchOf(search: string): ListSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    archived: params.has("archived"),
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
    belongsTo: belongsToOf(params.get("belongs-to")),
  };
}

/** The param a tab's page goes in, after the list's search. */
type TabPageParam = "changes-page";

/** A tab's page in a URL's search string, from its `param`. */
export function tabPageOf(search: string, param: TabPageParam) {
  return pageOf(new URLSearchParams(search).get(param));
}

/**
 * A tab's search: the list's search, then its `param=N` for a page after
 * the first.
 */
export function tabSearchFor(
  list: ListSearch,
  param: TabPageParam,
  page: number,
) {
  const params = listParams(list);
  if (page > 1) params.set(param, String(page));
  return searchOf(params);
}

/** The list's search in a request's URL. */
export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

/**
 * Only the list's search from a URL's search string, as `searchFor` writes
 * it: what every link in Entities' pages keeps, dropping anything else.
 */
export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

/**
 * The Legal Entity `id`'s page, on its Pay groups tab, keeping only the
 * list's search from `url`: where an action goes once it's done.
 */
export const legalEntityPageOf = (url: URL, id: string) =>
  `/entities/${id}${keepListSearch(url.search)}`;

/** `keepListSearch` of the current page's search, for its links. */
export function useListSearch() {
  return keepListSearch(useLocation().search);
}

/**
 * Navigates the list from the current page to `changes` of its search:
 * keeps its path, so a selection stays open, and the rest of the search,
 * starts again at the first page, and replaces the history entry, so each
 * search isn't a step back.
 */
export function useListNavigate() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return useCallback(
    (changes: Partial<Omit<ListSearch, "page">>) =>
      void navigate(
        {
          pathname,
          search: searchFor({ ...listSearchOf(search), ...changes, page: 1 }),
        },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, search],
  );
}
