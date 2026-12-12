import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * What the list shows: page `page`, `size` to a page, of the Workers matching
 * `query`, Archived or in use, with `misassigned`, only the Misassigned
 * ones, for an Administrator, and with `eor`, only the EOR workers.
 */
export interface ListSearch {
  query: string;
  archived: boolean;
  misassigned: boolean;
  eor: boolean;
  page: number;
  size: number;
}

/**
 * The list's search: `?q=…` for a query, `archived` for the Archived
 * Workers, `misassigned` for only the Misassigned ones, `eor` for only the
 * EOR workers, `page=N` for a page after the first and `size=N` for other than
 * `pageSize` to a page, or nothing for the first page of every Worker in
 * use.
 */
export function searchFor(list: ListSearch) {
  return searchOf(listParams(list));
}

/** The list's search as params, in the order `searchFor` writes them. */
function listParams({
  query,
  archived,
  misassigned,
  eor,
  page,
  size,
}: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (archived) params.set("archived", "");
  if (misassigned) params.set("misassigned", "");
  if (eor) params.set("eor", "");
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
    misassigned: params.has("misassigned"),
    eor: params.has("eor"),
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
  };
}

/**
 * Only the list's search from a URL's search string, as `searchFor` writes
 * it: what every link in the worker pages keeps, dropping anything else,
 * such as a tab's own page.
 */
export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

/** `keepListSearch` of the current page's search, for its links. */
export function useListSearch() {
  return keepListSearch(useLocation().search);
}

/**
 * The params a tab's page goes in, after the list's search, each set only by
 * that tab's own Pager.
 */
export type TabPageParam = "changes-page" | "notes-page";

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
 * Searches from the current page: keeps its path, so a selection stays open,
 * whether the list shows Archived, only Misassigned or only EOR workers, and its page
 * size, starts again at
 * the first page, and replaces the history entry, so each search isn't a step back.
 */
export function useSearch() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { archived, misassigned, eor, size } = listSearchOf(search);
  return useCallback(
    (query: string) =>
      void navigate(
        {
          pathname,
          search: searchFor({
            query,
            archived,
            misassigned,
            eor,
            page: 1,
            size,
          }),
        },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, archived, misassigned, eor, size],
  );
}
