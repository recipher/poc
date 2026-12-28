import { pageOf } from "@poc/db/paging";

/** The most of a list a page of it shows. */
export { pageSize } from "@poc/db/paging";

/** The page a list's search asks for, `?page=` or `param`: 1 without one. */
export const askedPageOf = (search: URLSearchParams, param = "page") =>
  pageOf(search.get(param));

/**
 * The address of page `page` of the list `param` pages on the page at `path`,
 * with the rest of its `search` as it is.
 */
export function listPageHref(
  path: string,
  search: URLSearchParams,
  param: string,
  page: number,
): string {
  const next = new URLSearchParams(search);
  next.set(param, String(page));
  return `${path}?${next}`;
}
