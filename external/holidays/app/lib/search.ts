import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * What the lists show: page `page`, `size` to a page, of the Countries
 * matching `query`, and a Country's year's Holidays, only the nationwide
 * ones and `region`'s if there's a `region` (its lowercase ISO 3166-2 code,
 * such as `gb-sct`, or "" for every Region), the Removed and Dropped ones
 * too if `removed`.
 */
export interface ListSearch {
  query: string;
  page: number;
  size: number;
  region: string;
  removed: boolean;
}

/** A Region's code as a URL writes it, lowercase: `gb-sct`. */
const regionParam = /^[a-z]{2}-[a-z0-9]+$/;

/**
 * The lists' search: the Countries column's, with Worker's parameters,
 * `?q=…` for a query, `page=N` for a page after the first and `size=N` for
 * other than `pageSize` to a page, then the Holidays column's,
 * `region=gb-sct` for one Region and `removed=1` for Show removed. Nothing
 * for the first page of every Country and every Region's Holidays in use.
 * No `region` is every Region, as for a Country just picked.
 */
export function searchFor({
  query,
  page,
  size,
  region = "",
  removed,
}: Omit<ListSearch, "region"> & { region?: string }) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  if (region) params.set("region", region);
  if (removed) params.set("removed", "1");
  return searchOf(params);
}

/** The lists' search in a URL's search string. */
export function listSearchOf(search: string): ListSearch {
  const params = new URLSearchParams(search);
  const region = params.get("region")?.toLowerCase() ?? "";
  return {
    query: params.get("q") ?? "",
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
    region: regionParam.test(region) ? region : "",
    removed: params.get("removed") === "1",
  };
}

/** The lists' search in a request's URL. */
export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

/**
 * Only the lists' search from a URL's search string, as `searchFor` writes
 * it: what every link in Holidays' pages keeps.
 */
export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

/** `keepListSearch` of the current page's search, for its links. */
export function useListSearch() {
  return keepListSearch(useLocation().search);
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
export function changesSearchFor(search: string, page: number) {
  const params = new URLSearchParams(keepListSearch(search));
  if (page > 1) params.set(changesPageParam, String(page));
  return searchOf(params);
}

/**
 * Searches from the current page: keeps its path, so a Country stays open,
 * the page size, Region and Show removed, starts again at the first page,
 * and replaces the history entry, so each search isn't a step back.
 */
export function useSearch() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { size, region, removed } = listSearchOf(search);
  return useCallback(
    (query: string) =>
      void navigate(
        {
          pathname,
          search: searchFor({ query, page: 1, size, region, removed }),
        },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, size, region, removed],
  );
}
