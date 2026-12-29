import type { Country } from "./countries";

/** The ISO weekdays, Monday (1) to Sunday (7), as a Working week holds them. */
export const isoWeekdays = [1, 2, 3, 4, 5, 6, 7] as const;
export type IsoWeekday = (typeof isoWeekdays)[number];

/** Each ISO weekday's name. */
export const isoWeekdayNames: Record<IsoWeekday, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

/** Each ISO weekday's short name. */
export const isoWeekdayShortNames: Record<IsoWeekday, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

/**
 * The Working week of every Country Holidays doesn't list, and of one newly
 * added to its list (ADR 0122). Defined once, here, so that every App counts
 * the same Working days.
 */
export const mondayToFriday: readonly IsoWeekday[] = [1, 2, 3, 4, 5];

/**
 * A Country's Working week: the days it works, at least one, as ISO
 * weekdays in order from Monday.
 */
export interface WorkingWeek {
  country: Country;
  days: readonly IsoWeekday[];
}
