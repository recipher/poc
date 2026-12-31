import { pageOf } from "@poc/db/paging";
import { searchOf as encodedSearchOf } from "@poc/ui/lib/search-string";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router";

interface PagedSearch {
  page: number;
  size: number;
}

/** Leaves commas as they are, so a list of values reads as one. */
export const searchOf = (params: URLSearchParams) =>
  encodedSearchOf(params).replaceAll("%2C", ",");

type TabPageParam = "changes-page";

export function tabPageOf(search: string, param: TabPageParam) {
  return pageOf(new URLSearchParams(search).get(param));
}

export function listSearchIn<S extends PagedSearch>({
  path,
  paramsOf,
  listSearchOf,
}: {
  path: string;
  paramsOf: (list: S) => URLSearchParams;
  listSearchOf: (search: string) => S;
}) {
  const searchFor = (list: S) => searchOf(paramsOf(list));

  const keepSearch = (search: string) => searchFor(listSearchOf(search));

  return {
    searchFor,
    listSearchOf,
    keepSearch,

    tabSearchFor(list: S, param: TabPageParam, page: number) {
      const params = paramsOf(list);
      if (page > 1) params.set(param, String(page));
      return searchOf(params);
    },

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
