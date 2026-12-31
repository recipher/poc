import { bulkGenerationPage } from "@poc/chrome/record-pages";
import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import type { Path } from "react-router";

import { listSearchIn } from "./list-search";

export interface ScheduleListSearch {
  query: string;
  archived: boolean;
  page: number;
  size: number;
}

export const schedulesPath = "/schedules";

export const {
  searchFor: scheduleSearchFor,
  listSearchOf: scheduleListSearchOf,
  tabSearchFor: scheduleTabSearchFor,
  keepSearch: keepScheduleSearch,
  pageOf: schedulePayGroupPageOf,
  useKeptSearch: useScheduleSearch,
  useListNavigate: useScheduleListNavigate,
} = listSearchIn<ScheduleListSearch>({
  path: schedulesPath,
  paramsOf({ query, archived, page, size }) {
    const params = new URLSearchParams();
    const q = query.trim();
    if (q) params.set("q", q);
    if (archived) params.set("archived", "");
    if (page > 1) params.set("page", String(page));
    if (size !== pageSize) params.set("size", String(size));
    return params;
  },
  listSearchOf(search) {
    const params = new URLSearchParams(search);
    return {
      query: params.get("q") ?? "",
      archived: params.has("archived"),
      page: pageOf(params.get("page")),
      size: sizeOf(params.get("size")),
    };
  },
});

export function generateFormAt(
  kept = "",
  {
    payGroupId,
    cycle,
    from,
    to,
  }: {
    payGroupId?: string;
    cycle?: string | null;
    from?: string;
    to?: string;
  } = {},
): Partial<Path> {
  const params = new URLSearchParams();
  if (payGroupId) params.set("payGroup", payGroupId);
  for (const [name, value] of new URLSearchParams(kept)) {
    params.append(name, value);
  }
  if (cycle) params.set("cycle", cycle);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return { pathname: `${schedulesPath}/generate`, search: searchOf(params) };
}

/** Where recent Bulk generations are listed. */
export const bulkGenerationsPath = `${schedulesPath}/bulk-generations`;

/** The page of the Bulk generation `id`, keeping the list's search, `kept`. */
export const bulkGenerationPageAt = (id: string, kept = ""): Partial<Path> => ({
  pathname: bulkGenerationPage(id).to,
  search: kept,
});

/**
 * The Pay group's page's route id, whose loader data says which Pay group
 * the App header's Generate schedules opens the form on.
 */
export const payGroupPageRoute = "routes/schedules-pay-group";
