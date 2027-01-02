import { rawValue, type ChangeField } from "@poc/ui/patterns/changes-tab";
import { formatDate, isDate } from "@poc/ui/lib/date";

const isClosure = (value: unknown): value is { date: string; name: unknown } =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { date?: unknown }).date === "string" &&
  isDate((value as { date: string }).date);

export const closureChangeField = {
  label: "Closure",
  format: (value) =>
    value === null
      ? rawValue(value)
      : isClosure(value)
        ? `${formatDate(value.date, { weekday: true })}${typeof value.name === "string" ? ` · ${value.name}` : ""}`
        : rawValue(value),
} satisfies ChangeField;

export const workedHolidayChangeField = {
  label: "Worked Holiday",
  format: (value) =>
    value === null
      ? rawValue(value)
      : typeof value === "string" && isDate(value)
        ? formatDate(value, { weekday: true })
        : rawValue(value),
} satisfies ChangeField;
