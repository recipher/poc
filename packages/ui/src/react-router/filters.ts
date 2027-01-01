import { useCallback, useEffect, useRef, useState } from "react";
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
 * change at once, while the list still loads: where it asks for another list than
 * the address does, the list is loading. Link the rows with it too, so that opening
 * one of the old rows keeps the change.
 */
export function useAddressFilters() {
  const { pathname, search: current } = useLocation();
  const { location, formMethod } = useNavigation();
  const navigate = useNavigate();
  // A form being saved has its action's address, and asks for no other list.
  const next = formMethod && formMethod !== "GET" ? undefined : location;
  const [asked, setAsked] = useState(current);
  if (next?.pathname === pathname && next.search !== asked) {
    setAsked(next.search);
  }
  const search =
    next && (next.pathname === pathname || sameSearch(next.search, asked))
      ? next.search
      : current;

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

function sameSearch(one: string, other: string) {
  const [a, b] = [one, other].map((search) => {
    const params = new URLSearchParams(search);
    params.sort();
    return params.toString();
  });
  return a === b;
}
