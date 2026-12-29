import type { ManagerSummary } from "@poc/tools/time-home";
import { formatDate } from "@poc/ui/lib/date";

import { counted } from "./counted.ts";

interface Span {
  firstDay: string;
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

export function spanText(span: Span): string {
  const { firstDay, lastDay, startsAfternoon, endsMorning } = span;
  if (lastDay === null) return `Since ${formatDate(firstDay)}`;
  const afternoon = startsAfternoon ? " (afternoon)" : "";
  const morning = endsMorning ? " (morning)" : "";
  const last = formatDate(lastDay) + morning;
  if (firstDay === lastDay) return morning ? last : last + afternoon;
  const first = formatDate(firstDay);
  const sameYear = firstDay.slice(0, 4) === lastDay.slice(0, 4);
  return `${sameYear ? first.slice(0, -5) : first}${afternoon} – ${last}`;
}

type Unit = ManagerSummary["leaveToDecide"]["items"][number]["unit"];

export function amountText(amount: number, unit: Unit): string {
  const size = Math.abs(amount);
  switch (unit) {
    case "days":
      return daysText(size);
    case "calendarDays":
      return counted(shownDays(size), "calendar day", "calendar days");
    case "hours":
      return hoursText(Math.round(size));
    case "weeks": {
      const weeks = Math.floor(size / 7);
      const days = size % 7;
      if (weeks === 0 && days > 0) return daysText(days);
      const whole = counted(weeks, "week", "weeks");
      return days === 0 ? whole : `${whole} ${daysText(days)}`;
    }
  }
}

const shownDays = (days: number) => Math.round(days * 100) / 100;

function daysText(days: number) {
  return counted(shownDays(days), "day", "days");
}

function hoursText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0 && rest > 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
