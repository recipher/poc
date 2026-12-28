import { isCountry, type Country } from "@poc/ui/lib/countries";

/** The Working Weeks Section's address, its grid's, and its Changes tab's. */
export const workingWeeksPath = "/working-weeks";
export const workingWeeksChangesPath = `${workingWeeksPath}/changes`;

/** The ISO weekdays, Monday (1) to Sunday (7), a Working week's columns. */
export const isoWeekdays = [1, 2, 3, 4, 5, 6, 7] as const;
export type IsoWeekday = (typeof isoWeekdays)[number];

/** Each ISO weekday's name, as the grid's columns say it. */
export const isoWeekdayNames: Record<IsoWeekday, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

/** Each ISO weekday's short name, as the grid's headers and Changes say it. */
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
 * The Working week of every Country nobody has set (ADR 0122), and of one
 * newly added.
 */
export const mondayToFriday: readonly IsoWeekday[] = [1, 2, 3, 4, 5];

/** The weekday after `day`, Sunday's being Monday. */
const dayAfter = (day: IsoWeekday) => (day === 7 ? 1 : day + 1) as IsoWeekday;

/** The weekday before `day`, Monday's being Sunday. */
const dayBefore = (day: IsoWeekday) => (day === 1 ? 7 : day - 1) as IsoWeekday;

/**
 * `days` in short, as Changes say a Working week: each run of days in a
 * row, round the week, as its first and last ("Sun–Thu", "Sat–Thu"), a
 * day alone by itself, the runs from Monday's on ("Mon–Thu, Sat"), and
 * all seven as "Mon–Sun".
 */
export function workingWeekInShort(days: readonly IsoWeekday[]): string {
  const working = new Set(days);
  if (working.size === isoWeekdays.length) {
    return `${isoWeekdayShortNames[1]}–${isoWeekdayShortNames[7]}`;
  }
  return isoWeekdays
    .filter((day) => working.has(day) && !working.has(dayBefore(day)))
    .map((first) => {
      let last = first;
      while (working.has(dayAfter(last))) last = dayAfter(last);
      return first === last
        ? isoWeekdayShortNames[first]
        : `${isoWeekdayShortNames[first]}–${isoWeekdayShortNames[last]}`;
    })
    .join(", ");
}

/** Whether `value` is a list of ISO weekdays, as a Change holds days. */
export const isIsoWeekdays = (value: unknown): value is IsoWeekday[] =>
  Array.isArray(value) &&
  value.every((day) => (isoWeekdays as readonly unknown[]).includes(day));

/** What the Working weeks page's forms do, as each submits its `intent`. */
const workingWeekIntents = ["add", "remove", "set-day"] as const;
export type WorkingWeekIntent = (typeof workingWeekIntents)[number];

/** A Working week form's `intent`, if it's one of the page's. */
export function workingWeekIntentIn(form: FormData) {
  const intent = form.get("intent");
  return workingWeekIntents.find((each) => each === intent);
}

/** A Working week form's `country`, if it's a Country's code. */
export function countryIn(form: FormData) {
  const country = form.get("country");
  return typeof country === "string" && isCountry(country)
    ? country
    : undefined;
}

/** A Working week form's `day`, if it's an ISO weekday. */
export function isoWeekdayIn(form: FormData) {
  const day = Number(form.get("day"));
  return isoWeekdays.find((each) => each === day);
}

/**
 * A Country's Working week: the days it works, at least one, as ISO
 * weekdays in order from Monday.
 */
export interface WorkingWeek {
  country: Country;
  days: readonly IsoWeekday[];
}
