import { keepListSearch } from "./search";

/**
 * The Account's detail page, keeping only the list's search from `request`'s
 * URL: the Workers tab's page stays behind.
 */
export function accountPath(request: Request, id: string) {
  return `/accounts/${id}${keepListSearch(new URL(request.url).search)}`;
}
