import { pageOf } from "@poc/db/paging";

export { pageSize } from "@poc/db/paging";

export const askedPageOf = (search: URLSearchParams, param = "page") =>
  pageOf(search.get(param));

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
