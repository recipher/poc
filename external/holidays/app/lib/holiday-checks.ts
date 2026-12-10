import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { isDate } from "@poc/ui/lib/date";

/** The longest name a Holiday may have. */
export const maxNameLength = 100;

/** How far either side of its date a Holiday's Observed date may fall. */
export const maxObservedDays = 7;

/** What the Holiday form says is wrong with a field. The server's schema says the same. */
export const holidayMessages = {
  name: "Enter a name",
  longName: `Keep the name to ${maxNameLength} characters or fewer`,
  date: "Choose a date",
  realDate: "Enter a real date",
  dateIn: (year: number) => `Enter a date in ${year}`,
  farObserved: `Enter an observed date within ${maxObservedDays} days of the date`,
  regions: "Choose only this Country's Regions",
};

/** The fields the Holiday form submits, in its order. */
export const holidayFields = ["name", "regions", "date", "observed"] as const;
export type HolidayField = (typeof holidayFields)[number];

const dayMs = 24 * 60 * 60 * 1000;

/** `iso`, a `YYYY-MM-DD` date, as UTC midnight's time. */
const timeOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Whether `observed` is more than `maxObservedDays` either side of `date`. */
export const observedTooFar = (date: string, observed: string) =>
  Math.abs(timeOf(observed) - timeOf(date)) > maxObservedDays * dayMs;

/**
 * What's wrong with the Holiday form's input for a Holiday in `year`, in
 * the browser, before it's sent: the same as the server's `holidayInput`
 * says, which stays the authority. A Region that isn't the Country's can't
 * be chosen in the browser, so only the server says so.
 */
export function holidayCheckFor(year: number) {
  return (values: Record<string, string>): FieldErrors<HolidayField> => {
    const errors: FieldErrors<HolidayField> = {};
    const name = values.name?.trim() ?? "";
    if (!name) errors.name = holidayMessages.name;
    else if (name.length > maxNameLength)
      errors.name = holidayMessages.longName;
    const date = values.date?.trim() ?? "";
    if (!date) errors.date = holidayMessages.date;
    else if (!isDate(date)) errors.date = holidayMessages.realDate;
    else if (Number(date.slice(0, 4)) !== year)
      errors.date = holidayMessages.dateIn(year);
    const observed = values.observed?.trim() ?? "";
    if (observed && !isDate(observed))
      errors.observed = holidayMessages.realDate;
    else if (observed && !errors.date && observedTooFar(date, observed))
      errors.observed = holidayMessages.farObserved;
    return errors;
  };
}
