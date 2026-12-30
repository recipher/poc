import { pageOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

import { type CarryOverFilter, isCarryOverFilter } from "./carry-overs-view.ts";

/** Stands for no Account in the list's search. Home links to it. */
export const unallocated = "unallocated";

/**
 * Stands for every Account in use the User manages, in the list's search.
 * Home links to it for someone whose HR teams cover Workers too (ADR 0108).
 */
export const yourAccounts = "yours";

/**
 * What Team's list shows: page `page` of the Workers matching `query`, in
 * use or Archived, of one Account or of all, and only those with
 * something to decide, or with Missing days, or everyone; or, with
 * `requests`, of the requests of the Workers matching `query` on `account`.
 */
export interface ListSearch {
  requests: boolean;
  /** Of the requests, only those Home counts for an HR team member. */
  hrTeam: boolean;
  query: string;
  /**
   * The id of the one Account whose Workers it shows, `unallocated` for those
   * with none, `yourAccounts` for those on any the User manages, or `""` for
   * all.
   */
  account: string;
  archived: boolean;
  decide: boolean;
  missing: boolean;
  page: number;
}

/**
 * The list's search: `?q=…` for a query, `account=<id>` for one Account's
 * Workers, `account=unallocated` for those with none or `account=yours` for
 * those on any Account the User manages, `decide=1` for only the Workers with
 * something to decide, `missing=1` for only those with Missing days,
 * `archived` for the Archived Workers and `page=N` for a page after the
 * first, or nothing for the first page of every Worker in use.
 * `list=requests` for the requests in place of the Workers, by who each waits
 * for, and with it `hr=1` for only those Home counts for an HR team member.
 * Home links to them.
 */
export function searchFor({
  requests,
  hrTeam,
  query,
  account,
  archived,
  decide,
  missing,
  page,
}: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (requests) params.set("list", "requests");
  if (hrTeam) params.set("hr", "1");
  if (account) params.set("account", account);
  if (decide) params.set("decide", "1");
  if (missing) params.set("missing", "1");
  if (archived) params.set("archived", "");
  if (page > 1) params.set("page", String(page));
  return searchOf(params);
}

/** The list's search in a URL's search string. */
export function listSearchOf(search: string): ListSearch {
  const params = new URLSearchParams(search);
  return {
    requests: params.get("list") === "requests",
    hrTeam: params.get("hr") === "1",
    query: params.get("q") ?? "",
    account: params.get("account") ?? "",
    archived: params.has("archived"),
    decide: params.get("decide") === "1",
    missing: params.get("missing") === "1",
    page: pageOf(params.get("page")),
  };
}

/** The list's search in a request's URL. */
export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

/**
 * Searches from the current page: keeps its path, so a selection stays open,
 * its Account, if any, and what else the list is narrowed to, starts again
 * at the first page, and replaces the history entry, so each search isn't a
 * step back.
 */
export function useSearch() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return useCallback(
    (query: string) =>
      void navigate(
        {
          pathname,
          search: searchFor({ ...listSearchOf(search), query, page: 1 }),
        },
        { replace: true, preventScrollReset: true },
      ),
    [navigate, pathname, search],
  );
}

/** The page of a list or a History a request asks for, by `page=N`. */
export const pageOfRequest = (request: Request) =>
  pageOf(new URL(request.url).searchParams.get("page"));

/** The query Team's list keeps while moving between Workers. */
const teamParams = [
  "q",
  "list",
  "hr",
  "account",
  "decide",
  "missing",
  "archived",
  "page",
];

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

/**
 * Where a request opens: in a dialog on its Worker's page, keeping `kept`,
 * Team's own search, so the list beside it stays as it is.
 */
export function requestAddress(
  { id, workerId }: { id: string; workerId: string },
  kept: string,
) {
  const params = new URLSearchParams(kept);
  params.set("timeoff", id);
  return { pathname: `/team/${workerId}`, search: searchOf(params) };
}

/** How many Adjustments, and Yearly additions, the Entitlements Section lists at first, and more each time. */
export const listedAtFirst = 20;

/** The Entitlements Section's two views, under one Worker search. */
export type EntitlementsView = "entitlements" | "carry-overs";

/**
 * What the Entitlements Section shows: page `page` of the Workers matching
 * `query`, the Worker chosen, if any, and how many Adjustments it lists;
 * or, in the Carry-overs `view`, the Carry-overs of every Worker matching
 * `query`, narrowed by `filter`, if any.
 */
export interface EntitlementsSearch {
  query: string;
  page: number;
  worker?: string;
  adjustments: number;
  view: EntitlementsView;
  filter?: CarryOverFilter;
  /** The page of the Carry-overs view's Leave years ending, after the first. */
  coming?: number;
  /** How many Yearly additions it lists, where more than `listedAtFirst`. */
  additions?: number;
}

/** The Entitlements Section's search in a URL's search string. */
export function entitlementsSearchOf(search: string): EntitlementsSearch {
  const params = new URLSearchParams(search);
  const listed = (name: "adjustments" | "additions") => {
    const shown = Number(params.get(name));
    return Number.isInteger(shown) && shown > listedAtFirst
      ? Math.min(shown, 1000)
      : listedAtFirst;
  };
  const additions = listed("additions");
  const filter = params.get("filter");
  const coming = pageOf(params.get("coming"));
  return {
    query: params.get("q") ?? "",
    page: pageOf(params.get("page")),
    worker: params.get("worker") || undefined,
    adjustments: listed("adjustments"),
    view: params.get("view") === "carry-overs" ? "carry-overs" : "entitlements",
    ...(isCarryOverFilter(filter) ? { filter } : {}),
    ...(coming > 1 ? { coming } : {}),
    ...(additions > listedAtFirst ? { additions } : {}),
  };
}

/**
 * The Entitlements Section's search: `?q=…`, `page=N` after the first,
 * `worker=<id>` for the Worker chosen and `adjustments=N` for more than
 * the first Adjustments, `additions=N` of the Yearly additions; `view=carry-overs` for the Carry-overs view, and
 * `filter=<key>` for a filter of it, and `coming=N` for a page after the
 * first of its Leave years ending.
 */
export function entitlementsSearchFor({
  query,
  page,
  worker,
  adjustments,
  view,
  filter,
  coming,
  additions,
}: EntitlementsSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  if (worker) params.set("worker", worker);
  if (adjustments > listedAtFirst) {
    params.set("adjustments", String(adjustments));
  }
  if (additions && additions > listedAtFirst) {
    params.set("additions", String(additions));
  }
  if (view === "carry-overs") {
    params.set("view", view);
    if (filter) params.set("filter", filter);
    if (coming && coming > 1) params.set("coming", String(coming));
  }
  return searchOf(params);
}
