import { pageOf } from "@poc/db/paging";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * What the list shows: page `page` of the Workers matching `query`,
 * Archived or in use.
 */
export interface ListSearch {
  query: string;
  archived: boolean;
  page: number;
}

/**
 * The list's search: `?q=…` for a query, `archived` for the Archived
 * Workers and `page=N` for a page after the first, or nothing for the first
 * page of every Worker in use.
 */
export function searchFor({ query, archived, page }: ListSearch) {
  const q = query.trim();
  const params = [
    ...(q ? [new URLSearchParams({ q }).toString()] : []),
    ...(archived ? ["archived"] : []),
    ...(page > 1 ? [`page=${page}`] : []),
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
  };
}

/** The list's search in a request's URL. */
export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

/**
 * Searches from the current page: keeps its path, so a selection stays open,
 * and whether the list shows Archived Workers, starts again at the first
 * page, and replaces the history entry, so each search isn't a step back.
 */
export function useSearch() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { archived } = listSearchOf(search);
  return useCallback(
    (query: string) =>
      void navigate(
        { pathname, search: searchFor({ query, archived, page: 1 }) },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, archived],
  );
}
