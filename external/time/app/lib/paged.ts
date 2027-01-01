import { offsetOf, pagesOf, shownPage } from "@poc/db/paging";

/** Which page of a list is shown, as `ListPager` takes it. */
export interface Paged {
  page: number;
  pages: number;
  size: number;
  /** How many there are on every page together. */
  total: number;
}

const perPage = 10;

/**
 * The page of `found` a list shows: the one `asked` for (the last, if past it), or,
 * where none is, the one with the record that's open, at `openAt`, if it's listed.
 */
export function pageBeside<One>(
  found: readonly One[],
  asked: number | undefined,
  openAt: number,
): Paged & { items: One[] } {
  const pages = pagesOf(found.length, perPage);
  const page = shownPage(
    asked ?? Math.floor(Math.max(openAt, 0) / perPage) + 1,
    pages,
  );
  const from = offsetOf(page, perPage);
  return {
    items: found.slice(from, from + perPage),
    page,
    pages,
    size: perPage,
    total: found.length,
  };
}
