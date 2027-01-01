import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import { useLocation, useNavigate, useNavigation } from "react-router";

export interface ListSearch {
  query: string;
  page: number;
  size: number;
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
    region: regionParam.test(region) ? region : "",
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
 * The year's own search, and a way to change it, which goes to the year at `path`: a
 * Holiday that's open closes, as it may not be in the new list. `asked` has the change
 * while it still loads. Unlike `useAddressFilters`, whose list this isn't, it keeps the
 * Countries' page.
 */
export function useYearSearch(path: string) {
  const current = useLocation();
  const { location, formMethod } = useNavigation();
  const navigate = useNavigate();
  const loading = !formMethod && location?.pathname === path;
  const asked = listSearchOf((loading ? location : current).search);
  const closes = current.pathname !== path;
  return {
    asked,
    change: (changed: Partial<Pick<ListSearch, "region" | "removed">>) =>
      void navigate(
        { pathname: path, search: searchFor({ ...asked, ...changed }) },
        { replace: !closes, preventScrollReset: !closes },
      ),
  };
}
