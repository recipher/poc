import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * What the list shows, as Worker's list carries it: page `page`, `size` to
 * a page, of the Workers matching `query`, in use or Archived.
 */
export interface ListSearch {
  query: string;
  archived: boolean;
  page: number;
  size: number;
}

/**
 * The list's search: `?q=…` for a query, `archived` for the Archived
 * Workers, `page=N` for a page after the first and `size=N` for other than
 * `pageSize` to a page, or nothing for the first page of every Worker in
 * use.
 */
export function searchFor({ query, archived, page, size }: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (archived) params.set("archived", "");
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  return searchOf(params);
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
 * Only the list's search from the current page's search string, as
 * `searchFor` writes it: what the links on a Worker's page keep.
 */
export function useListSearch() {
  return searchFor(listSearchOf(useLocation().search));
}

/** The list's search in a request's URL. */
export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

/**
 * Searches from the current page: keeps its path, so a selection stays open,
 * whether the list shows Archived, and its page size, starts again at the
 * first page, and replaces the history entry, so each search isn't a step
 * back.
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

/** The query Team's list keeps while moving between Workers. */
const teamParams = ["q", "decide", "archived", "page"];

/**
 * Only Team's own query from `search`, in its order: what the sections
 * strip's Team link keeps from a page in Team.
 */
export function keepTeamSearch(search: string) {
  const kept = new URLSearchParams();
  for (const [name, value] of new URLSearchParams(search)) {
    if (teamParams.includes(name)) kept.append(name, value);
  }
  return searchOf(kept);
}
