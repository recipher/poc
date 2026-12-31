import type { PayRunView } from "../data/track.server";
import { askedPageOf, firstPage, searchForPage } from "./list-page";
import { filtersOf, type ListFilters, searchWith } from "./pay-run-filters";

const viewParameter = "view";

const listViews: readonly (string | null)[] = [
  "active",
  "historical",
  "all",
] satisfies PayRunView[];

/**
 * Whether an address opens Progress, not the List: it does unless it asks
 * for a view of the List, or holds a filter that only the List offers.
 */
export function isProgress(search: string) {
  if (listViews.includes(new URLSearchParams(search).get(viewParameter)))
    return false;
  const shared = progressFiltersOf(search);
  return Object.keys(filtersOf(search)).every((filter) => filter in shared);
}

/** The view of the List an address asks for. */
export function listViewOf(search: string): PayRunView {
  const view = new URLSearchParams(search).get(viewParameter);
  return view === "historical" || view === "all" ? view : "active";
}

/**
 * The query that opens the List on `view`, keeping `search`'s filters. It
 * always names the view, as an address without one may open Progress.
 */
export function searchForList(search: string, view: PayRunView = "active") {
  const params = firstPage(new URLSearchParams(search));
  params.set(viewParameter, view);
  return `?${params}`;
}

/**
 * The query that changes the List's filters, staying on its view. Beside a
 * Pay run opened from Progress it names none, so the way back is still there.
 */
export function searchWithinList(search: string, filters: ListFilters) {
  const changed = searchWith(search, filters);
  return isProgress(search)
    ? changed
    : searchForList(changed, listViewOf(search));
}

export type ProgressFilters = Pick<
  ListFilters,
  "search" | "accountId" | "operationsTeamId"
>;

/** The filters an address holds that Progress shares with the List. */
export function progressFiltersOf(search: string): ProgressFilters {
  const { search: text, accountId, operationsTeamId } = filtersOf(search);
  return {
    ...(text && { search: text }),
    ...(accountId && { accountId }),
    ...(operationsTeamId && { operationsTeamId }),
  };
}

/** The query that opens Progress, keeping the filters it shares. */
export const searchForProgress = (search: string) =>
  searchWith("", progressFiltersOf(search));

/** The query back to Progress from a Pay run opened from it, at its page. */
export const searchBackToProgress = (search: string) =>
  searchForPage(
    searchForProgress(search),
    askedPageOf(search, "progress-page"),
    "progress-page",
  );
