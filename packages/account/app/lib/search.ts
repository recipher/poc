import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * What the list shows: page `page`, `size` to a page, of the Accounts
 * matching `query`, Archived or in use.
 */
export interface ListSearch {
  query: string;
  archived: boolean;
  page: number;
  size: number;
}

/**
 * The list's search: `?q=…` for a query, `archived` for the Archived
 * Accounts, `page=N` for a page after the first and `size=N` for other than
 * `pageSize` to a page, or nothing for the first page of every Account in
 * use.
 */
export function searchFor(list: ListSearch) {
  return searchOf(listParams(list));
}

/** The list's search as params, in the order `searchFor` writes them. */
function listParams({ query, archived, page, size }: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (archived) params.set("archived", "");
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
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
  };
}

/**
 * Only the list's search from a URL's search string, as `searchFor` writes
 * it: what every link in the account pages keeps, dropping anything else,
 * such as the Workers tab's `workers-page` or the Changes tab's
 * `changes-page`.
 */
export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

/** `keepListSearch` of the current page's search, for its links. */
export function useListSearch() {
  return keepListSearch(useLocation().search);
}

/** The Workers tab's page's param, which only its own Pager sets. */
const workersPageParam = "workers-page";

/** The Workers tab's page in a URL's search string, from `workers-page`. */
export function workersPageOf(search: string) {
  return pageOf(new URLSearchParams(search).get(workersPageParam));
}

/**
 * The Workers tab's search: the list's search, then `workers-page=N` for a
 * page after the first. Only the Workers tab's own Pager sets it.
 */
export function workersSearchFor(list: ListSearch, page: number) {
  const params = listParams(list);
  if (page > 1) params.set(workersPageParam, String(page));
  return searchOf(params);
}

/** The Changes tab's page's param, which only its own Pager sets. */
const changesPageParam = "changes-page";

/** The Changes tab's page in a URL's search string, from `changes-page`. */
export function changesPageOf(search: string) {
  return pageOf(new URLSearchParams(search).get(changesPageParam));
}

/**
 * The Changes tab's search: the list's search, then `changes-page=N` for a
 * page after the first. Only the Changes tab's own Pager sets it.
 */
export function changesSearchFor(list: ListSearch, page: number) {
  const params = listParams(list);
  if (page > 1) params.set(changesPageParam, String(page));
  return searchOf(params);
}

/** The Notes tab's page's param, which only its own Pager sets. */
const notesPageParam = "notes-page";

/** The Notes tab's page in a URL's search string, from `notes-page`. */
export function notesPageOf(search: string) {
  return pageOf(new URLSearchParams(search).get(notesPageParam));
}

/**
 * The Notes tab's search: the list's search, then `notes-page=N` for a page
 * after the first. Only the Notes tab's own Pager sets it.
 */
export function notesSearchFor(list: ListSearch, page: number) {
  const params = listParams(list);
  if (page > 1) params.set(notesPageParam, String(page));
  return searchOf(params);
}

/** The list's search in a request's URL. */
export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

/**
 * Searches from the current page: keeps its path, so a selection stays open,
 * whether the list shows Archived Accounts and its page size, starts again at
 * the first page, and replaces the history entry, so each search isn't a step back.
 */
export function useSearch() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { archived, size } = listSearchOf(search);
  return useCallback(
    (query: string) =>
      void navigate(
        { pathname, search: searchFor({ query, archived, page: 1, size }) },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, archived, size],
  );
}
