/**
 * Who else of a Worker's Account is off while their request is:
 * the clash sentence an Approver reads on a request's card. It never
 * stops them deciding. Pure and client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";

import { daysText } from "./policies.ts";
import { stateNames, type TimeOffState } from "./time-off.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";

export interface ClashingTimeOff {
  workerId: string;
  workerName: string;
  typeName: string;
  state: Exclude<TimeOffState, "declined" | "cancelled">;
  dates: readonly string[];
}

export interface Clash {
  sentence: string;
  tinted: boolean;
  others: string[];
}

export function clashOf({
  account,
  size,
  dates,
  calendar,
  others,
}: {
  account: string;
  size: number;
  dates: readonly string[];
  calendar: WorkingCalendar;
  others: readonly ClashingTimeOff[];
}): Clash {
  const mine = new Set(
    dates.filter((date) => dayOf(calendar, date).kind === "working"),
  );
  const offOn = new Map<string, Set<string>>();
  const lines: string[] = [];
  for (const timeOff of others) {
    const shared = timeOff.dates.filter((date) => mine.has(date));
    if (shared.length === 0) continue;
    for (const date of shared) {
      const off = offOn.get(date) ?? new Set<string>();
      off.add(timeOff.workerId);
      offOn.set(date, off);
    }
    lines.push(
      `${timeOff.workerName}: ${timeOff.typeName} (${stateNames[timeOff.state]}), ${daysText(shared.length)} in common`,
    );
  }
  let peak: { date: string; off: number } | undefined;
  for (const [date, workers] of offOn) {
    if (
      !peak ||
      workers.size > peak.off ||
      (workers.size === peak.off && date < peak.date)
    ) {
      peak = { date, off: workers.size };
    }
  }
  if (!peak) {
    return {
      sentence: `Nobody else in ${account} is off then.`,
      tinted: false,
      others: [],
    };
  }
  // The Worker themself is off too, on the busiest day.
  const off = peak.off + 1;
  return {
    sentence: `With this, ${off} of ${account}’s ${size} are off on ${formatDate(peak.date, { weekday: true, year: false })}.`,
    tinted: off * 2 >= size,
    others: lines,
  };
}
