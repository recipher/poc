import type { PayRunView } from "../data/track.server";
import { firstPage } from "./list-page";
import { filtersOf, searchWith } from "./pay-run-filters";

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

/** The query that opens Progress, keeping the filters it shares. */
export function searchForProgress(search: string) {
  const { search: text, accountId, operationsTeamId } = filtersOf(search);
  const params = new URLSearchParams(
    searchWith("", { search: text, accountId, operationsTeamId }),
  );
  params.set(viewParameter, "progress");
  return `?${params}`;
}
