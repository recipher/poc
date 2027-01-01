import { useFormAction, useLocation } from "react-router";

import { searchOf } from "../lib/search-string";

/*
  React Router's server writes a parameter that's only on or off as `?archived=`,
  and the browser as `?archived`. What a page draws from the address must be the
  same in both, or React warns that they differ.
*/

/** The address's search, for a link that keeps it. */
export function useAddressSearch() {
  return normal(useLocation().search);
}

/** The address a `<Form>` submits to by itself, for its `action`, with the same search. */
export function useOwnFormAction() {
  const [path, ...search] = useFormAction().split("?");
  return path + normal(search.join("?"));
}

const normal = (search: string) => searchOf(new URLSearchParams(search));
