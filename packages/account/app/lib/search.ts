import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

export interface ListSearch {
  query: string;
  archived: boolean;
  page: number;
  size: number;
}

export function searchFor(list: ListSearch) {
  return searchOf(listParams(list));
}

function listParams({ query, archived, page, size }: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (archived) params.set("archived", "");
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  return params;
}

export function listSearchOf(search: string): ListSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    archived: params.has("archived"),
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
  };
}

export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

export function useListSearch() {
  return keepListSearch(useLocation().search);
}

export type TabPageParam =
  "workers-page" | "legal-entities-page" | "changes-page" | "notes-page";

export function tabPageOf(search: string, param: TabPageParam) {
  return pageOf(new URLSearchParams(search).get(param));
}

export function tabSearchFor(
  list: ListSearch,
  param: TabPageParam,
  page: number,
) {
  const params = listParams(list);
  if (page > 1) params.set(param, String(page));
  return searchOf(params);
}

export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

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
