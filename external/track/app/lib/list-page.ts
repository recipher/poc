import { offsetOf, pageOf, pageSize, pagesOf, shownPage } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";

export function pageOfList<Item>(
  all: readonly Item[],
  asked = 1,
  size = pageSize,
) {
  const pages = pagesOf(all.length, size);
  const page = shownPage(asked, pages);
  const from = offsetOf(page, size);
  return {
    total: all.length,
    page,
    pages,
    items: all.slice(from, from + size),
  };
}

export const askedPageOf = (search: string) =>
  pageOf(new URLSearchParams(search).get("page"));

export function searchForPage(search: string, page: number) {
  const params = new URLSearchParams(search);
  if (page > 1) params.set("page", String(page));
  else firstPage(params);
  return searchOf(params);
}

export function firstPage(params: URLSearchParams) {
  params.delete("page");
  return params;
}

export const pageHolding = (index: number, size = pageSize) =>
  Math.floor(index / size) + 1;
