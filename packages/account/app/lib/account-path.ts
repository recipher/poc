import { keepListSearch } from "./search";

export function accountPath(request: Request, id: string, tab = "") {
  return `/accounts/${id}${tab}${keepListSearch(new URL(request.url).search)}`;
}
