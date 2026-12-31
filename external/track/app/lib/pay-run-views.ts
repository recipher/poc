import { searchOf } from "@poc/ui/lib/search-string";

import type { PayRunView } from "../data/track.server";
import { askedPageOf, firstPage, searchForPage } from "./list-page";
import {
  filtersOf,
  type ListFilters,
  searchWith,
  switchedOn,
} from "./pay-run-filters";

const viewParameter = "view";
const accountPartyParameter = "account-party";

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
 * The query that opens the List on `view`, keeping `search`'s filters but
 * the one only Progress offers. It always names the view, as an address
 * without one may open Progress.
 */
export function searchForList(search: string, view: PayRunView = "active") {
  const params = firstPage(new URLSearchParams(search));
  params.delete(accountPartyParameter);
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
> & {
  /** Only those with their Account as a Party to the next Milestone. */
  accountIsParty?: boolean;
};

/** The filters an address holds for Progress: the List's, and its own. */
export function progressFiltersOf(search: string): ProgressFilters {
  const { search: text, accountId, operationsTeamId } = filtersOf(search);
  const accountIsParty =
    new URLSearchParams(search).get(accountPartyParameter) === switchedOn;
  return {
    ...(text && { search: text }),
    ...(accountId && { accountId }),
    ...(operationsTeamId && { operationsTeamId }),
    ...(accountIsParty && { accountIsParty }),
  };
}

/** `search` with Progress narrowed by its own filter or not, on page one. */
export function searchForAccountParty(search: string, narrowed: boolean) {
  const params = firstPage(new URLSearchParams(search));
  if (narrowed) params.set(accountPartyParameter, switchedOn);
  else params.delete(accountPartyParameter);
  return searchOf(params);
}

/** The query that opens Progress, keeping the filters it offers. */
export function searchForProgress(search: string) {
  const filters = progressFiltersOf(search);
  return searchForAccountParty(
    searchWith("", filters),
    filters.accountIsParty ?? false,
  );
}

/** The query back to Progress from a Pay run opened from it, at its page. */
export const searchBackToProgress = (search: string) =>
  searchForPage(
    searchForProgress(search),
    askedPageOf(search, "progress-page"),
    "progress-page",
  );
