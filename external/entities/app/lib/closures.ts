import { rawValue, type ChangeField } from "@poc/ui/components/changes-tab";
import { isDate } from "@poc/ui/lib/date";

import { formatWeekdayDate } from "./pay-groups";

/** Whether `value` is a Closure, as a Change records it. */
const isClosure = (value: unknown): value is { date: string; name: unknown } =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { date?: unknown }).date === "string" &&
  isDate((value as { date: string }).date);

/**
 * A Change's `closure`, the Closure a Party's Change added or removed: by
 * its weekday, date and name, "Thu 24 Dec 2026 · Christmas Eve", or None,
 * on the side it wasn't (ADR 0063).
 */
export const closureChangeField = {
  label: "Closure",
  format: (value) =>
    value === null
      ? "None"
      : isClosure(value)
        ? `${formatWeekdayDate(value.date)}${typeof value.name === "string" ? ` · ${value.name}` : ""}`
        : rawValue(value),
} satisfies ChangeField;

/**
 * A Change's `workedHoliday`, the Worked Holiday a Party's Change added or
 * removed: by its weekday and date, "Fri 25 Dec 2026", or None, on the side
 * it wasn't (ADR 0063).
 */
export const workedHolidayChangeField = {
  label: "Worked Holiday",
  format: (value) =>
    value === null
      ? "None"
      : typeof value === "string" && isDate(value)
        ? formatWeekdayDate(value)
        : rawValue(value),
} satisfies ChangeField;
