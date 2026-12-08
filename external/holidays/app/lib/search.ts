import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * What the Countries column shows: page `page`, `size` to a page, of the
 * Countries matching `query`.
 */
export interface ListSearch {
  query: string;
  page: number;
  size: number;
}

/**
 * The Countries column's search, with Worker's parameters: `?q=…` for a
 * query, `page=N` for a page after the first and `size=N` for other than
 * `pageSize` to a page, or nothing for the first page of every Country.
 */
export function searchFor({ query, page, size }: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  return searchOf(params);
}

/** The Countries column's search in a URL's search string. */
export function listSearchOf(search: string): ListSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
  };
}

/** The Countries column's search in a request's URL. */
export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

/**
 * Only the Countries column's search from a URL's search string, as
 * `searchFor` writes it: what every link in Holidays' pages keeps.
 */
export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

/**
 * Searches from the current page: keeps its path, so a Country stays open,
 * and the page size, starts again at the first page, and replaces the
 * history entry, so each search isn't a step back.
 */
export function useSearch() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { size } = listSearchOf(search);
  return useCallback(
    (query: string) =>
      void navigate(
        { pathname, search: searchFor({ query, page: 1, size }) },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, size],
  );
}
