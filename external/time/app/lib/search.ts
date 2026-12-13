import { pageOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * What Team's list shows: page `page` of the Workers matching `query`, in
 * use or Archived, and only those with something to decide, or everyone.
 */
export interface ListSearch {
  query: string;
  archived: boolean;
  decide: boolean;
  page: number;
}

/**
 * The list's search: `?q=…` for a query, `decide=1` for only the Workers
 * with something to decide, `archived` for the Archived Workers and
 * `page=N` for a page after the first, or nothing for the first page of
 * every Worker in use.
 */
export function searchFor({ query, archived, decide, page }: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (decide) params.set("decide", "1");
  if (archived) params.set("archived", "");
  if (page > 1) params.set("page", String(page));
  return searchOf(params);
}

/** The list's search in a URL's search string. */
export function listSearchOf(search: string): ListSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    archived: params.has("archived"),
    decide: params.get("decide") === "1",
    page: pageOf(params.get("page")),
  };
}

/** The list's search in a request's URL. */
export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

/**
 * Searches from the current page: keeps its path, so a selection stays open,
 * and whether the list shows Archived or only those with something to
 * decide, starts again at the first page, and replaces the history entry,
 * so each search isn't a step back.
 */
export function useSearch() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { archived, decide } = listSearchOf(search);
  return useCallback(
    (query: string) =>
      void navigate(
        { pathname, search: searchFor({ query, archived, decide, page: 1 }) },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, archived, decide],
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

/** How many Adjustments the Entitlements tab lists at first, and more each time. */
export const adjustmentsShown = 20;

/**
 * What the Entitlements tab shows: page `page` of the Workers matching
 * `query`, the Worker chosen, if any, and how many Adjustments it lists.
 */
export interface EntitlementsSearch {
  query: string;
  page: number;
  worker?: string;
  adjustments: number;
}

/** The Entitlements tab's search in a URL's search string. */
export function entitlementsSearchOf(search: string): EntitlementsSearch {
  const params = new URLSearchParams(search);
  const shown = Number(params.get("adjustments"));
  return {
    query: params.get("q") ?? "",
    page: pageOf(params.get("page")),
    worker: params.get("worker") || undefined,
    adjustments:
      Number.isInteger(shown) && shown > adjustmentsShown
        ? Math.min(shown, 1000)
        : adjustmentsShown,
  };
}

/**
 * The Entitlements tab's search: `?q=…`, `page=N` after the first,
 * `worker=<id>` for the Worker chosen and `adjustments=N` for more than
 * the first Adjustments.
 */
export function entitlementsSearchFor({
  query,
  page,
  worker,
  adjustments,
}: EntitlementsSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  if (worker) params.set("worker", worker);
  if (adjustments > adjustmentsShown) {
    params.set("adjustments", String(adjustments));
  }
  return searchOf(params);
}
