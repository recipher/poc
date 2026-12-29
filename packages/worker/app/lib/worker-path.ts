import { keepListSearch } from "./search";

/**
 * The Worker's detail page, keeping only the list's search from `request`'s
 * URL, so New's `?account=` stays behind.
 */
export function workerPath(request: Request, id: string) {
  return `/workers/${id}${keepListSearch(new URL(request.url).search)}`;
}

export function listPath(request: Request) {
  return `/${keepListSearch(new URL(request.url).search)}`;
}
