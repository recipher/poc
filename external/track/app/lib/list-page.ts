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
    size,
    items: all.slice(from, from + size),
  };
}

/**
 * The parameters that hold a page. Progress has one of its own, since a Pay
 * run opened from it keeps its address, beside a List with pages too. So have
 * a Pay run's own tabs, whose pages are about that Pay run alone.
 */
const tabPages = ["notes-page", "changes-page"] as const;
export type PageParameter =
  "page" | "progress-page" | (typeof tabPages)[number];

export const askedPageOf = (
  search: string,
  parameter: PageParameter = "page",
) => pageOf(new URLSearchParams(search).get(parameter));

export function searchForPage(
  search: string,
  page: number,
  parameter: PageParameter = "page",
) {
  const params = new URLSearchParams(search);
  if (page > 1) params.set(parameter, String(page));
  else params.delete(parameter);
  return searchOf(params);
}

/** `params` back on page one, of the List and of Progress. */
export function firstPage(params: URLSearchParams) {
  params.delete("page" satisfies PageParameter);
  params.delete("progress-page" satisfies PageParameter);
  return params;
}

export const pageHolding = (index: number, size = pageSize) =>
  Math.floor(index / size) + 1;

/** `search` without the pages of the open Pay run's tabs, to open another. */
export function withoutTabPages(search: string) {
  const params = new URLSearchParams(search);
  for (const parameter of tabPages) params.delete(parameter);
  return searchOf(params);
}
