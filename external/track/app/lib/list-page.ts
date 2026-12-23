// A list shown a page at a time, from rows already found and sorted: pure,
// so the loaders and the Tools share it.
import { offsetOf, pageOf, pageSize, pagesOf, shownPage } from "@poc/db/paging";

/**
 * The page `asked` of `all`, `size` to a page (`pageSize` by default): the
 * first for one before it and the last for one past the end, with how
 * many there are in all and how many pages they fill.
 */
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

/** The page a list's URL search asks for, `?page=`: 1 without one. */
export const askedPageOf = (search: string) =>
  pageOf(new URLSearchParams(search).get("page"));

/**
 * `search` asking for page `page`, keeping the rest of it, as a `?…`
 * search or `""`: page 1 is the list without `?page=`.
 */
export function searchForPage(search: string, page: number) {
  const params = new URLSearchParams(search);
  if (page > 1) params.set("page", String(page));
  else params.delete("page");
  const query = params.toString();
  return query ? `?${query}` : "";
}
