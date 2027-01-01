import { offsetOf, pagesOf, shownPage } from "@poc/db/paging";

/**
 * Page `page` of `items`, `size` to a page, as a list's query pages its
 * rows (`@poc/db/paging`): the first for a page before it, and the last for
 * one past the end. For a list held whole, so a Tool can page it.
 */
export function pageOfItems<Item>(
  items: readonly Item[],
  page: number,
  size: number,
) {
  const pages = pagesOf(items.length, size);
  const shown = shownPage(page, pages);
  const offset = offsetOf(shown, size);
  return {
    items: items.slice(offset, offset + size),
    total: items.length,
    page: shown,
    pages,
    size,
  };
}
