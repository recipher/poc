import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/** `?q=…` for a query, or nothing for an empty one. */
export function searchFor(query: string) {
  const q = query.trim();
  return q ? `?${new URLSearchParams({ q })}` : "";
}

/** The search query in a request's URL. */
export function queryOf(request: Request) {
  return new URL(request.url).searchParams.get("q") ?? "";
}

/**
 * Searches from the current page: keeps its path, so a selection stays open,
 * and replaces the history entry, so each search isn't a step back.
 */
export function useSearch() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return useCallback(
    (query: string) =>
      void navigate(
        { pathname, search: searchFor(query) },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname],
  );
}
