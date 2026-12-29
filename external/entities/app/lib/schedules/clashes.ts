// Clashes: the days holding dates from more than one Cycle or Off-cycle.
// Pure, plain ISO dates. A clash only flags a day: it never refuses
// anything.

export const clashInWords = "Dates from more than one cycle on this day";

export interface ClashingSchedule {
  cycle: string;
  dates: readonly { milestone: string; on: string }[];
}

export interface Clash<S extends ClashingSchedule = ClashingSchedule> {
  day: string;
  dates: { schedule: S; milestone: string }[];
}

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
