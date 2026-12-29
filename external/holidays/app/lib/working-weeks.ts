import { isCountry } from "@poc/ui/lib/countries";
import {
  type IsoWeekday,
  isoWeekdays,
  isoWeekdayShortNames,
} from "@poc/ui/lib/working-weeks";

/** The Working Weeks Section's address, its grid's, and its Changes tab's. */
export const workingWeeksPath = "/working-weeks";
export const workingWeeksChangesPath = `${workingWeeksPath}/changes`;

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
