import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/** What the list shows: the Accounts matching `query`, Archived or in use. */
export interface ListSearch {
  query: string;
  archived: boolean;
}

/**
 * The list's search: `?q=…` for a query, `archived` for the Archived
 * Accounts, or nothing for every Account in use.
 */
export function searchFor({ query, archived }: ListSearch) {
  const q = query.trim();
  const params = [
    ...(q ? [new URLSearchParams({ q }).toString()] : []),
    ...(archived ? ["archived"] : []),
  ];
  return params.length > 0 ? `?${params.join("&")}` : "";
}

/** The list's search in a URL's search string. */
export function listSearchOf(search: string): ListSearch {
  const params = new URLSearchParams(search);
  return { query: params.get("q") ?? "", archived: params.has("archived") };
}

/** The list's search in a request's URL. */
export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

/**
 * Searches from the current page: keeps its path, so a selection stays open,
 * and whether the list shows Archived Accounts, and replaces the history
 * entry, so each search isn't a step back.
 */
export function useSearch() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { archived } = listSearchOf(search);
  return useCallback(
    (query: string) =>
      void navigate(
        { pathname, search: searchFor({ query, archived }) },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, archived],
  );
}
