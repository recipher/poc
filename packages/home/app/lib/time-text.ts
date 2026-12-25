// How Home words Time's dates and amounts, as Time's own pages do.
import { formatDate } from "@poc/ui/lib/date";

import { counted } from "./counted.ts";
import type { ManagerSummary } from "./time-summary.server.ts";

/** Time off's days. */
interface Span {
  firstDay: string;
  /** `null` for an Open Absence. */
  lastDay: string | null;
  startsAfternoon: boolean;
  endsMorning: boolean;
}

/**
 * The days `span` covers, with any Half day at its ends: "15 Jun 2027
 * (morning)", "15 Jun (afternoon) – 19 Jun 2027", or "Since 15 Jun 2027".
 */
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

/**
 * An amount's size in its Type's `unit`, as Time counts it: "2.5 days",
 * "7h 30m" of minutes, "1 week 5 days" of calendar days.
 */
export function amountText(amount: number, unit: Unit): string {
  const size = Math.abs(amount);
  switch (unit) {
    case "days":
      return daysText(size);
    case "calendarDays":
      return counted(size, "calendar day", "calendar days");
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

function daysText(days: number) {
  // To two places, as Time shows them.
  return counted(Math.round(days * 100) / 100, "day", "days");
}

function hoursText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0 && rest > 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
