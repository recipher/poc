// Clashes: the days holding dates from more than one Cycle or Off-cycle.
// Pure, plain ISO dates. A clash only flags a day: it never refuses
// anything.

/** What a clash's warning marker says, on a chip or a day. */
export const clashInWords = "Dates from more than one cycle on this day";

/** A Schedule shown, tagged by its Cycle or Off-cycle, with its dates. */
export interface ClashingSchedule {
  /** Its Cycle's or Off-cycle's id. */
  cycle: string;
  dates: readonly { milestone: string; on: string }[];
}

/** A day with dates from more than one Cycle, each with its Schedule. */
export interface Clash<S extends ClashingSchedule = ClashingSchedule> {
  /** ISO. */
  day: string;
  /** Every date on it, in the order the Schedules were given. */
  dates: { schedule: S; milestone: string }[];
}

/**
 * Each day, in order, holding dates of `schedules` from more than one
 * Cycle or Off-cycle, with all its dates, those Schedules' and
 * Milestones'. Dates within one Cycle never clash with each other, and a
 * Cycle in `hidden` doesn't count.
 */
export function clashesOf<S extends ClashingSchedule>(
  schedules: readonly S[],
  hidden: ReadonlySet<string> = new Set(),
): Clash<S>[] {
  const days = new Map<string, Clash<S>["dates"]>();
  for (const schedule of schedules) {
    if (hidden.has(schedule.cycle)) continue;
    for (const { milestone, on } of schedule.dates) {
      days.set(on, [...(days.get(on) ?? []), { schedule, milestone }]);
    }
  }
  return [...days]
    .filter(
      ([, dates]) =>
        new Set(dates.map(({ schedule }) => schedule.cycle)).size > 1,
    )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, dates]) => ({ day, dates }));
}
