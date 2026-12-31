import type { PayRunView } from "../data/track.server";
import { askedPageOf, firstPage, searchForPage } from "./list-page";
import { filtersOf, type ListFilters, searchWith } from "./pay-run-filters";

const viewParameter = "view";

/** Whether an address asks for Progress, not the List. */
export const isProgress = (search: string) =>
  new URLSearchParams(search).get(viewParameter) === "progress";

/** The view of the List an address asks for. */
export function listViewOf(search: string): PayRunView {
  const view = new URLSearchParams(search).get(viewParameter);
  return view === "historical" || view === "all" ? view : "active";
}

/** The query that opens the List on `view`, keeping `search`'s filters. */
export function searchForList(search: string, view: PayRunView = "active") {
  const params = firstPage(new URLSearchParams(search));
  if (view === "active") params.delete(viewParameter);
  else params.set(viewParameter, view);
  const query = params.toString();
  return query ? `?${query}` : "";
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
export function searchForProgress(search: string) {
  const params = new URLSearchParams(searchWith("", progressFiltersOf(search)));
  params.set(viewParameter, "progress");
  return `?${params}`;
}

/** The query back to Progress from a Pay run opened from it, at its page. */
export const searchBackToProgress = (search: string) =>
  searchForPage(
    searchForProgress(search),
    askedPageOf(search, "progress-page"),
    "progress-page",
  );
