import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

export interface ListSearch {
  query: string;
  page: number;
  size: number;
  region: string;
  removed: boolean;
}

const regionParam = /^[a-z]{2}-[a-z0-9]+$/;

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

export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

export function useListSearch() {
  return keepListSearch(useLocation().search);
}

const changesPageParam = "changes-page";

export function changesPageOf(search: string) {
  return pageOf(new URLSearchParams(search).get(changesPageParam));
}

export function changesSearchFor(search: string, page: number) {
  const params = new URLSearchParams(keepListSearch(search));
  if (page > 1) params.set(changesPageParam, String(page));
  return searchOf(params);
}

/** Replaces the history entry so each search isn't a back step. */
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
