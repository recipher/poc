import { mondayToFriday } from "@poc/ui/lib/working-weeks";
import type { RouterContextProvider } from "react-router";

import { timeDataContext } from "../data/workers.server";
import { workingPatternsDataContext } from "../data/working-patterns.server";
import { todayContext } from "./today.server";
import { standardDayMinutes } from "./working-days";

/**
 * What a Working pattern tab shows of the Worker `workerId`, as Team's tab and
 * the Worker's own read-only page share it: their patterns, each with its
 * History, and the Working week and Standard day that apply before the
 * first.
 */
export async function workingPatternTabOf(
  context: Readonly<RouterContextProvider>,
  workerId: string,
) {
  const time = context.get(timeDataContext);
  const patternsData = context.get(workingPatternsDataContext);
  const [patterns, calendar] = await Promise.all([
    patternsData.patternsOf(workerId),
    time.workingCalendarInput(workerId, []),
  ]);
  const histories = await patternsData.historiesOf(
    patterns.map(({ id }) => id),
  );
  return {
    patterns: patterns.map(({ id, from, weeks, minutes, version }) => ({
      id,
      from,
      weeks,
      minutes,
      version,
      history: (histories[id] ?? []).map(({ kind, by, at, before, after }) => ({
        kind,
        by: { id: by.id, name: by.name },
        at: at.toISOString(),
        before,
        after,
      })),
    })),
    workingWeek: calendar?.workingWeek ?? mondayToFriday,
    standardDay: calendar?.standardDay ?? standardDayMinutes,
    today: context.get(todayContext),
  };
}
