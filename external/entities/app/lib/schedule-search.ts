import { pageOf, pageSize, sizeOf } from "@poc/db/paging";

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
  path: "/schedules",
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
 * The Generate form's search, on the Pay group `payGroupId`: then `kept`,
 * the list's search as `keepScheduleSearch` gives it, then the Cycle
 * (none for the Regular cycle) and range to open on, where given.
 */
export function generateSearchFor(
  payGroupId: string,
  kept = "",
  {
    cycle,
    from,
    to,
  }: { cycle?: string | null; from?: string; to?: string } = {},
) {
  const params = new URLSearchParams({ payGroup: payGroupId });
  for (const [name, value] of new URLSearchParams(kept)) {
    params.append(name, value);
  }
  if (cycle) params.set("cycle", cycle);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return `?${params}`;
}

/**
 * A route's `handle` that names, from its loader's data, the Pay group the
 * App header's Generate schedules opens the form on from its page and its
 * tabs, or none.
 */
export interface GenerateOnHandle {
  generateOn(loaderData: unknown): string | undefined;
}
