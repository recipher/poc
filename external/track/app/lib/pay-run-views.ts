import { searchOf } from "@poc/ui/lib/search-string";

import type { PayRunView } from "../data/track.server";
import { askedPageOf, firstPage, searchForPage } from "./list-page";
import { filtersOf, type ListFilters, searchWith } from "./pay-run-filters";

const viewParameter = "view";
const accountPartyParameter = "account-party";

/** Whether an address asks for Progress, not the List. */
export const isProgress = (search: string) =>
  new URLSearchParams(search).get(viewParameter) === "progress";

/** The view of the List an address asks for. */
export function listViewOf(search: string): PayRunView {
  const view = new URLSearchParams(search).get(viewParameter);
  return view === "historical" || view === "all" ? view : "active";
}

/**
 * The query that opens the List on `view`, keeping `search`'s filters but
 * the one only Progress offers.
 */
export function searchForList(search: string, view: PayRunView = "active") {
  const params = firstPage(new URLSearchParams(search));
  params.delete(accountPartyParameter);
  if (view === "active") params.delete(viewParameter);
  else params.set(viewParameter, view);
  const query = params.toString();
  return query ? `?${query}` : "";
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
    new URLSearchParams(search).get(accountPartyParameter) === "yes";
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
  if (narrowed) params.set(accountPartyParameter, "yes");
  else params.delete(accountPartyParameter);
  return searchOf(params);
}

/** The query that opens Progress, keeping the filters it offers. */
export function searchForProgress(search: string) {
  const filters = progressFiltersOf(search);
  const params = new URLSearchParams(searchWith("", filters));
  params.set(viewParameter, "progress");
  return searchForAccountParty(`?${params}`, filters.accountIsParty ?? false);
}

/** The query back to Progress from a Pay run opened from it, at its page. */
export const searchBackToProgress = (search: string) =>
  searchForPage(
    searchForProgress(search),
    askedPageOf(search, "progress-page"),
    "progress-page",
  );
