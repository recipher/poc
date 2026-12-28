import { pageOf } from "@poc/db/paging";

/** The page a list's search asks for, `?page=` or `param`: 1 without one. */
export const askedPageOf = (search: URLSearchParams, param = "page") =>
  pageOf(search.get(param));

/** The address of page `page` of the list at `path`: `path` for the first. */
export const pageHref = (path: string, page: number) =>
  page === 1 ? path : `${path}?page=${page}`;
