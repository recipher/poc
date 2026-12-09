import { keepListSearch } from "./search";

/**
 * The Account's detail page, or its tab at `tab` (such as `/notes`),
 * keeping only the list's search from `request`'s URL: the tabs' pages stay
 * behind.
 */
export function accountPath(request: Request, id: string, tab = "") {
  return `/accounts/${id}${tab}${keepListSearch(new URL(request.url).search)}`;
}
