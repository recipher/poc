import { searchOf } from "@poc/ui/lib/search-string";
import type { FilterValues } from "@poc/ui/patterns/filters";

import type { PayRunView } from "../data/track.server";
import {
  askedPageOf,
  firstPage,
  type PageParameter,
  searchForPage,
} from "./list-page";
import {
  filtersOf,
  filterValuesOf,
  isOn,
  type ListFilters,
} from "./pay-run-filters";

const viewParameter = "view";
export const accountPartyParameter = "account-party";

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
 * What else changes with any filter of `search`: Progress goes back to its
 * first page, and the List names its view, as an address without one may open
 * Progress. Beside a Pay run opened from Progress the List names none, so the
 * way back is still there.
 */
export const withAnyFilter = (search: string): FilterValues => ({
  ["progress-page" satisfies PageParameter]: undefined,
  ...(!isProgress(search) && {
    [accountPartyParameter]: undefined,
    [viewParameter]: listViewOf(search),
  }),
});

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
  const accountIsParty = isOn(
    new URLSearchParams(search),
    accountPartyParameter,
  );
  return {
    ...(text && { search: text }),
    ...(accountId && { accountId }),
    ...(operationsTeamId && { operationsTeamId }),
    ...(accountIsParty && { accountIsParty }),
  };
}

/** Progress's filters by their parameters in the address. */
export const progressValuesOf = ({
  accountIsParty,
  ...filters
}: ProgressFilters): FilterValues => ({
  ...filterValuesOf(filters),
  [accountPartyParameter]: accountIsParty,
});

/**
 * The query that opens Progress, keeping the filters it offers, and its page
 * beside a Pay run opened from it.
 */
export function searchForProgress(search: string) {
  const params = new URLSearchParams();
  const values = progressValuesOf(progressFiltersOf(search));
  for (const [name, value] of Object.entries(values)) {
    if (value) params.set(name, value === true ? "" : value);
  }
  return searchForPage(
    searchOf(params),
    askedPageOf(search, "progress-page"),
    "progress-page",
  );
}

/** Whether `pathname` is a Pay run's, which the List shows beside it. */
export const isPayRunOpen = (pathname: string) =>
  pathname.replace(/\/$/, "") !== "/pay-runs";

/**
 * What an address asks the Pay runs page to list. Beside a Pay run that's the
 * List, whichever view it was opened from.
 */
export function askedOf({
  pathname,
  search,
}: Pick<URL, "pathname" | "search">) {
  return isProgress(search) && !isPayRunOpen(pathname)
    ? {
        layout: "progress" as const,
        filters: progressFiltersOf(search),
        page: askedPageOf(search, "progress-page"),
      }
    : {
        layout: "list" as const,
        view: listViewOf(search),
        filters: filtersOf(search),
        page: askedPageOf(search),
      };
}
