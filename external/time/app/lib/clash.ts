/**
 * Who else of a Worker's Account is off while their request is:
 * the clash sentence an Approver reads on a request's card. It never
 * stops them deciding. Pure and client-safe.
 */
import { weekdayShortText } from "./days.ts";
import { daysText } from "./policies.ts";
import { stateNames, type TimeOffState } from "./time-off.ts";
import { dayOf, type WorkingCalendar } from "./working-days.ts";

/** Another Worker's Standing Time off, by the days it counts. */
export interface ClashingTimeOff {
  workerId: string;
  workerName: string;
  typeName: string;
  state: Exclude<TimeOffState, "declined" | "cancelled">;
  /** The dates it counts, Requested Time off's too. */
  dates: readonly string[];
}

/** A clash in words, `tinted` when half the Account or more would be off. */
export interface Clash {
  sentence: string;
  tinted: boolean;
  /** Each other Time off sharing a day, with the days in common. */
  others: string[];
}

/**
 * The clash a request counting `dates` makes in the Account named
 * `account`, of `size` Workers in use, with the `others` Standing Time
 * off of its other Workers: on the day most of them are off, the earliest
 * of those, how many would be off with this one too ("With this, 3 of
 * Acme Robotics’s 7 are off on Wed 26 Aug."), then who, with what, and
 * how many days in common. Tinted when that's half the Account or more.
 * Only the Worker's Working days by `calendar` clash, as any Time off
 * counts them: a weekend inside leave in weeks clashes with nobody.
 */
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
    sentence: `With this, ${off} of ${account}’s ${size} are off on ${weekdayShortText(peak.date)}.`,
    tinted: off * 2 >= size,
    others: lines,
  };
}
