import { rawValue, type ChangeField } from "@poc/ui/components/changes-tab";
import { isDate } from "@poc/ui/lib/date";

import { formatWeekdayDate } from "./pay-groups";

const isClosure = (value: unknown): value is { date: string; name: unknown } =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { date?: unknown }).date === "string" &&
  isDate((value as { date: string }).date);

export const closureChangeField = {
  label: "Closure",
  format: (value) =>
    value === null
      ? "None"
      : isClosure(value)
        ? `${formatWeekdayDate(value.date)}${typeof value.name === "string" ? ` · ${value.name}` : ""}`
        : rawValue(value),
} satisfies ChangeField;

export const workedHolidayChangeField = {
  label: "Worked Holiday",
  format: (value) =>
    value === null
      ? "None"
      : typeof value === "string" && isDate(value)
        ? formatWeekdayDate(value)
        : rawValue(value),
} satisfies ChangeField;
