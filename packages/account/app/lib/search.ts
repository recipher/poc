import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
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
export function searchFor({ query, archived, page, size }: ListSearch) {
  const q = query.trim();
  const params = [
    ...(q ? [new URLSearchParams({ q }).toString()] : []),
    ...(archived ? ["archived"] : []),
    ...(page > 1 ? [`page=${page}`] : []),
    ...(size !== pageSize ? [`size=${size}`] : []),
  ];
  return params.length > 0 ? `?${params.join("&")}` : "";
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
 * such as the Workers tab's `workers-page`.
 */
export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

/** The Workers tab's page in a URL's search string, from `workers-page`. */
export function workersPageOf(search: string) {
  return pageOf(new URLSearchParams(search).get("workers-page"));
}

/**
 * The Workers tab's search: the list's search, then `workers-page=N` for a
 * page after the first. Only the Workers tab's own Pager sets it.
 */
export function workersSearchFor(list: ListSearch, page: number) {
  const search = searchFor(list);
  if (page <= 1) return search;
  return `${search ? `${search}&` : "?"}workers-page=${page}`;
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
