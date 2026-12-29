import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { searchOf } from "@poc/ui/lib/search-string";
import type { Path } from "react-router";

import { listSearchIn } from "./list-search";

/**
 * What the Schedules list shows: page `page`, `size` to a page, of the
 * Legal Entities whose legal name matches `query`, open or, with
 * `archived`, Archived, with their Pay groups.
 */
export interface ScheduleListSearch {
  query: string;
  archived: boolean;
  page: number;
  size: number;
}

/**
 * Where the Schedules list is, each Pay group's page below it, as
 * `app/routes.ts` serves them.
 */
export const schedulesPath = "/schedules";

/**
 * The Schedules list's search: `?q=…` for a query, `archived` for the
 * Archived Legal Entities, `page=N` for a page after the first, and `size=N` for other than `pageSize` to a page.
 * Nothing for the first page of every Legal Entity.
 */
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

/**
 * The Generate form's address: on the Pay group `payGroupId`, or none,
 * with the Cycle (none for the Regular cycle) and range to open on, where
 * given, and `kept`, the list's search as `keepScheduleSearch` gives it.
 */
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

/**
 * The Pay group's page's route id, whose loader data says which Pay group
 * the App header's Generate schedules opens the form on.
 */
export const payGroupPageRoute = "routes/schedules-pay-group";
