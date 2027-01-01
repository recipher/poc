import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import type { Country } from "@poc/ui/lib/countries";
import { searchOf } from "@poc/ui/lib/search-string";
import { useLocation, useNavigate, useNavigation } from "react-router";

import { countryPath, countryYearPath } from "./country";
import { nationwide } from "./regions";

export interface ListSearch {
  query: string;
  page: number;
  size: number;
  /** A Region's code, in lower case, or `nationwide`. Empty for every Region. */
  region: string;
  removed: boolean;
  /** Which of a year's two shows, where there's only room for one. */
  view: "list" | "calendar";
}

const regionParam = /^[a-z]{2}-[a-z0-9]+$/;

export function searchFor({
  query,
  page,
  size,
  region,
  removed,
  view,
}: ListSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  if (size !== pageSize) params.set("size", String(size));
  if (region) params.set("region", region);
  if (removed) params.set("removed", "1");
  if (view !== "list") params.set("view", view);
  return searchOf(params);
}

export function listSearchOf(search: string): ListSearch {
  const params = new URLSearchParams(search);
  const region = params.get("region")?.toLowerCase() ?? "";
  return {
    query: params.get("q") ?? "",
    page: pageOf(params.get("page")),
    size: sizeOf(params.get("size")),
    region: region === nationwide || regionParam.test(region) ? region : "",
    removed: params.get("removed") === "1",
    view: params.get("view") === "calendar" ? "calendar" : "list",
  };
}

export function listSearchOfRequest(request: Request) {
  return listSearchOf(new URL(request.url).search);
}

export function keepListSearch(search: string) {
  return searchFor(listSearchOf(search));
}

export function useListSearch() {
  return keepListSearch(useLocation().search);
}

const changesPageParam = "changes-page";

export function changesPageOf(search: string) {
  return pageOf(new URLSearchParams(search).get(changesPageParam));
}

export function changesSearchFor(search: string, page: number) {
  const params = new URLSearchParams(keepListSearch(search));
  if (page > 1) params.set(changesPageParam, String(page));
  return searchOf(params);
}

/**
 * Where the User asked to be in the Country at `shown`, whose year is on show: the
 * address on its way, or else the current one. Links built from it keep a choice that
 * still loads. `asked` is its search, `year` and `path` its year's, and `viewHref` the
 * same page in the other view, so that what's open stays.
 *
 * `loading` is whether another year's or filter's Holidays are on their way, but not a
 * Holiday opening. `filter` closes an open Holiday, as it may not be in the new list,
 * and is never a step in the history. Unlike `useAddressFilters`, whose list this
 * isn't, this keeps the Countries' page.
 */
export function useYearSearch(shown: { country: Country; year: number }) {
  const current = useLocation();
  const { location: next, formMethod } = useNavigation();
  const navigate = useNavigate();
  const years = `${countryPath(shown.country)}/`;
  const nextYear =
    !formMethod && next?.pathname.startsWith(years)
      ? /^\d{4}/.exec(next.pathname.slice(years.length))?.[0]
      : undefined;
  const at = next && nextYear ? next : current;
  const year = nextYear ? Number(nextYear) : shown.year;
  const path = countryYearPath(shown.country, year);
  const asked = listSearchOf(at.search);
  const now = listSearchOf(current.search);
  return {
    asked,
    year,
    path,
    loading:
      year !== shown.year ||
      asked.region !== now.region ||
      asked.removed !== now.removed,
    viewHref: (view: ListSearch["view"]) =>
      at.pathname +
      changesSearchFor(searchFor({ ...asked, view }), changesPageOf(at.search)),
    filter: (changed: Partial<Pick<ListSearch, "region" | "removed">>) =>
      void navigate(
        { pathname: path, search: searchFor({ ...asked, ...changed }) },
        { replace: true, preventScrollReset: current.pathname === path },
      ),
  };
}
