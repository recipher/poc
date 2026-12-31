import { useEffect } from "react";
import { useFetcher, useLocation } from "react-router";

import { isIsoDate, partsOf } from "./days.ts";
import type { WorkingCalendar } from "./working-days.ts";

const params = { firstDay: "count-from", lastDay: "count-to" } as const;

/** The dates `useCalendarFor` asked the page's loader to count by, if any. */
export const countingAskedOf = (search: URLSearchParams) =>
  Object.values(params)
    .map((name) => search.get(name) ?? "")
    .filter(isIsoDate);

/**
 * The Worker's `calendar`, holding every year `span` touches, so that days
 * past the years the page loaded aren't counted without their Holidays:
 * where it doesn't, the page's loader is asked for one that does
 * (`countingAskedOf`). `loading` while that's awaited, when nothing is to be
 * counted.
 */
export function useCalendarFor(
  calendar: WorkingCalendar,
  { firstDay, lastDay }: { firstDay: string; lastDay: string },
): { calendar: WorkingCalendar; loading: boolean } {
  const { load, data } = useFetcher<{ calendar: WorkingCalendar }>();
  const { pathname } = useLocation();
  const holds = ({ years }: WorkingCalendar) =>
    !isIsoDate(firstDay) ||
    !isIsoDate(lastDay) ||
    lastDay < firstDay ||
    !years ||
    (years[0] <= partsOf(firstDay).year && partsOf(lastDay).year <= years[1]);
  const loaded = data?.calendar;
  const held = holds(calendar)
    ? calendar
    : loaded && holds(loaded)
      ? loaded
      : undefined;
  const asked = held
    ? undefined
    : `${pathname}?${new URLSearchParams({ [params.firstDay]: firstDay, [params.lastDay]: lastDay })}`;
  useEffect(() => {
    if (asked !== undefined) void load(asked);
  }, [asked, load]);
  return { calendar: held ?? calendar, loading: held === undefined };
}
