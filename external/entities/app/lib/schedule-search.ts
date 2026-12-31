import { bulkGenerationPage } from "@poc/chrome/record-pages";
import { pageOf, pageSize, sizeOf } from "@poc/db/paging";
import { useEffect, useState } from "react";
import {
  useFetchers,
  useLocation,
  useNavigate,
  useNavigation,
  type Path,
} from "react-router";

import { listSearchIn, searchOf } from "./list-search";
import { isParty, type Party } from "./milestone-sets";

export const scheduleViews = ["list", "month", "year"] as const;

export type ScheduleView = (typeof scheduleViews)[number];

/** How a Pay group's Schedules tab shows its Schedules. */
export interface ScheduleOptions {
  view: ScheduleView;
  /** The Month calendar's month, by its 1st, or today's if undefined. */
  month: string | undefined;
  /** The Year calendar's year, or today's if undefined. */
  year: number | undefined;
  /** The Cycles switched off, by id: one Pay group's, but for the Regular. */
  hide: readonly string[];
  /** The Parties whose Holidays the calendars leave out. */
  hideHolidays: readonly Party[];
  archivedCycles: boolean;
  /** Whether the List has the periods without a Schedule. */
  unscheduled: boolean;
}

export interface ScheduleListSearch extends ScheduleOptions {
  query: string;
  archived: boolean;
  page: number;
  size: number;
}

export const schedulesPath = "/schedules";

const listed = (value: string | null) => [
  ...new Set((value ?? "").split(",").filter(Boolean)),
];

function setOptions(
  params: URLSearchParams,
  {
    view,
    month,
    year,
    hide,
    hideHolidays,
    archivedCycles,
    unscheduled,
  }: ScheduleOptions,
) {
  if (view !== "list") params.set("view", view);
  if (month) params.set("month", month.slice(0, 7));
  if (year) params.set("year", String(year));
  if (hide.length > 0) params.set("hide", hide.join());
  if (hideHolidays.length > 0) {
    params.set("hide-holidays", hideHolidays.join());
  }
  if (archivedCycles) params.set("archived-cycles", "");
  if (unscheduled) params.set("unscheduled", "");
}

function optionsOf(params: URLSearchParams): ScheduleOptions {
  const month = params.get("month") ?? "";
  const year = params.get("year") ?? "";
  return {
    view: scheduleViews.find((view) => view === params.get("view")) ?? "list",
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? `${month}-01` : undefined,
    year: /^[1-9]\d{3}$/.test(year) ? Number(year) : undefined,
    hide: listed(params.get("hide")),
    hideHolidays: listed(params.get("hide-holidays")).filter(isParty),
    archivedCycles: params.has("archived-cycles"),
    unscheduled: params.has("unscheduled"),
  };
}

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
  paramsOf({ query, archived, page, size, ...options }) {
    const params = new URLSearchParams();
    const q = query.trim();
    if (q) params.set("q", q);
    if (archived) params.set("archived", "");
    if (page > 1) params.set("page", String(page));
    if (size !== pageSize) params.set("size", String(size));
    setOptions(params, options);
    return params;
  },
  listSearchOf(search) {
    const params = new URLSearchParams(search);
    return {
      query: params.get("q") ?? "",
      archived: params.has("archived"),
      page: pageOf(params.get("page")),
      size: sizeOf(params.get("size")),
      ...optionsOf(params),
    };
  },
});

/** The page's search for another Pay group, whose Cycles are its own. */
export function useOtherPayGroupSearch() {
  const list = scheduleListSearchOf(useLocation().search);
  return scheduleSearchFor({ ...list, hide: [] });
}

/**
 * The Schedules tab's options, from the page's search, and their setter. A
 * choice shows at once. Its address replaces the history entry, so it isn't a
 * step back, and reruns no loader, as none reads the options. While anything
 * saves or loads, the address waits: navigating would interrupt a submission
 * before its Schedules are read again.
 */
export function useScheduleOptions() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const navigating = useNavigation().state !== "idle";
  const fetching = useFetchers().length > 0;
  const [chosen, setChosen] = useState<{
    pathname: string;
    changes: Partial<ScheduleOptions>;
  }>();
  const changes = chosen?.pathname === pathname ? chosen.changes : undefined;
  const list = { ...scheduleListSearchOf(search), ...changes };
  const next = scheduleSearchFor(list);
  const reached = next === keepScheduleSearch(search);
  if (chosen && (!changes || reached)) setChosen(undefined);

  const waiting = !changes || reached || navigating || fetching;
  useEffect(() => {
    if (waiting) return;
    void navigate(
      { pathname, search: next },
      {
        replace: true,
        preventScrollReset: true,
        defaultShouldRevalidate: false,
      },
    );
  }, [waiting, navigate, pathname, next]);

  const choose = (more: Partial<ScheduleOptions>) =>
    setChosen((was) => ({
      pathname,
      changes: {
        ...(was?.pathname === pathname ? was.changes : undefined),
        ...more,
      },
    }));
  return [list as ScheduleOptions, choose] as const;
}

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
 * the App header's Generate Schedules opens the form on.
 */
export const payGroupPageRoute = "routes/schedules-pay-group";
