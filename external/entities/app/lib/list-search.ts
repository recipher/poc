import { pageOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

/** What every section's list search holds: the page shown, and its size. */
interface PagedSearch {
  page: number;
  size: number;
}

/** The param a tab's page goes in, after the list's search. */
type TabPageParam = "changes-page";

/** A tab's page in a URL's search string, from its `param`. */
export function tabPageOf(search: string, param: TabPageParam) {
  return pageOf(new URLSearchParams(search).get(param));
}

/**
 * A section's list search, `S`, in a URL: `paramsOf` writes it as params,
 * leaving each at its default out, and `listSearchOf` reads it back, a
 * malformed or unknown value as its default. `path` is the section's, where
 * its records' pages are (`/entities`, `/providers`).
 */
export function listSearchIn<S extends PagedSearch>({
  path,
  paramsOf,
  listSearchOf,
}: {
  path: string;
  paramsOf: (list: S) => URLSearchParams;
  listSearchOf: (search: string) => S;
}) {
  /** The list's search, as a URL's search string: nothing at every default. */
  const searchFor = (list: S) => searchOf(paramsOf(list));

  /**
   * Only the list's search from a URL's search string, as `searchFor`
   * writes it: what every link in the section keeps, dropping anything
   * else.
   */
  const keepSearch = (search: string) => searchFor(listSearchOf(search));

  return {
    searchFor,
    listSearchOf,
    keepSearch,

    /**
     * A tab's search: the list's search, then its `param=N` for a page
     * after the first.
     */
    tabSearchFor(list: S, param: TabPageParam, page: number) {
      const params = paramsOf(list);
      if (page > 1) params.set(param, String(page));
      return searchOf(params);
    },

    /**
     * The record `id`'s page, keeping only the list's search from `url`:
     * where an action goes once it's done.
     */
    pageOf: (url: URL, id: string) => `${path}/${id}${keepSearch(url.search)}`,

    /** `keepSearch` of the current page's search, for its links. */
    useKeptSearch() {
      return keepSearch(useLocation().search);
    },

    /**
     * Navigates the list from the current page to `changes` of its search:
     * keeps its path, so a selection stays open, and the rest of the
     * search, starts again at the first page, and replaces the history
     * entry, so each search isn't a step back.
     */
    useListNavigate() {
      const { pathname, search } = useLocation();
      const navigate = useNavigate();
      return useCallback(
        (changes: Partial<Omit<S, "page">>) =>
          void navigate(
            {
              pathname,
              search: searchFor({
                ...listSearchOf(search),
                ...changes,
                page: 1,
              }),
            },
            { replace: true, preventScrollReset: true },
          ),
        [navigate, pathname, search],
      );
    },
  };
}
