import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigation } from "react-router";

import { searchOf } from "../lib/search-string";
import type { FilterValues } from "../patterns/filters";

/**
 * A list's search and filters, kept in the address, for a `ListAndDetail` or its
 * `Filters`. `change` takes what changed by its parameter's name: text, `true` for
 * one that's only on or off (`?archived`), and nothing to take it out. It starts
 * again at the first page (`page`), leaves the other parameters and the record
 * open, and replaces the history entry, so that no change is a step back.
 *
 * Read the values from `search`, as the loader does from its request. It has a
 * change at once, while the list still loads.
 */
export function useAddressFilters() {
  const { pathname, search: current } = useLocation();
  const { location: next } = useNavigation();
  const navigate = useNavigate();
  const search = next?.pathname === pathname ? next.search : current;

  // Read as each change is made: a search comes a moment after it's typed, and
  // must keep a filter chosen or a record opened in between.
  const latest = useRef({ pathname, search });
  useEffect(() => {
    latest.current = { pathname, search };
  }, [pathname, search]);

  const change = useCallback(
    (changed: FilterValues) => {
      const params = new URLSearchParams(latest.current.search);
      params.delete("page");
      for (const [name, value] of Object.entries(changed)) {
        if (value) params.set(name, value === true ? "" : value);
        else params.delete(name);
      }
      latest.current = { ...latest.current, search: searchOf(params) };
      void navigate(latest.current, {
        replace: true,
        preventScrollReset: true,
      });
    },
    [navigate],
  );
  return { search, change };
}
