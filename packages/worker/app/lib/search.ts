import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useLocation } from "react-router";

export interface ListSearch {
  query: string;
  archived: boolean;
  misassigned: boolean;
  eor: boolean;
  page: number;
  size: number;
}

export function searchFor(list: ListSearch) {
  return searchOf(listParams(list));
}

function listParams({
  query,
  archived,
  misassigned,
  eor,
  page,
  size,
}: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (archived) params.set("archived", "");
  if (misassigned) params.set("misassigned", "");
  if (eor) params.set("eor", "");
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  return params;
}

export function listSearchOf(search: string): ListSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    archived: params.has("archived"),
    misassigned: params.has("misassigned"),
    eor: params.has("eor"),
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
  };
}

export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

/** Whether a search or filter narrows the list. */
export function narrowed({ query, archived, misassigned, eor }: ListSearch) {
  return Boolean(query.trim()) || archived || misassigned || eor;
}

export function useListSearch() {
  return keepListSearch(useLocation().search);
}

export type TabPageParam = "changes-page" | "notes-page";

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
