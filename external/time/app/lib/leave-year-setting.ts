/** When a Policy starts a Leave year, and how the pages say it. Client-safe. */

/**
 * When a Policy starts a Leave year (ADR 0104): on a fixed day, from 1 to
 * 28, and month, from 1 to 12, the same for every Worker, or on each
 * Worker's own Start date or 1 to 11 whole months after it.
 */
export type LeaveYear =
  | { from?: "date"; day: number; month: number }
  | { from: "startDate"; months: number };

/** The months, January first, as a Leave year's start names them. */
export const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** The last day of a month a fixed Leave year may start on, as every month has it. */
export const mostLeaveYearDay = 28;

/** The whole months after the Start date a Policy may choose: on it, or to 11. */
export const offeredMonthsAfterStart: readonly number[] = Array.from(
  { length: 12 },
  (_, months) => months,
);

/** One of `offeredMonthsAfterStart` as it's chosen: "on it", "6 months after it". */
export const monthsAfterStartText = (months: number) =>
  months === 0
    ? "on it"
    : `${months} ${months === 1 ? "month" : "months"} after it`;

/**
 * When a Leave year starts, as its form's fields hold it: which of the two
 * kinds, and what's typed or chosen of each, so that changing kind and back
 * keeps it.
 */
export interface TypedLeaveYear {
  from: "date" | "startDate";
  day: string;
  month: string;
  /** Whole months after the Start date. */
  months: string;
}

/** `leaveYear` as its form's fields, the other kind's as they'd start out. */
export const typedLeaveYearOf = (leaveYear: LeaveYear): TypedLeaveYear =>
  leaveYear.from === "startDate"
    ? {
        from: "startDate",
        day: "1",
        month: "1",
        months: String(leaveYear.months),
      }
    : {
        from: "date",
        day: String(leaveYear.day),
        month: String(leaveYear.month),
        months: "0",
      };

/** What the form sends of `typed`: the fields of the kind chosen. */
export const sentLeaveYear = ({
  from,
  day,
  month,
  months,
}: TypedLeaveYear): Record<string, string> =>
  from === "startDate" ? { from, months } : { from, day, month };

/**
 * What `typed` comes to while it's typed, or nothing where its day isn't
 * one. The action is the authority on what may be saved.
 */
export function leaveYearTyped({
  from,
  day,
  month,
  months,
}: TypedLeaveYear): LeaveYear | undefined {
  if (from === "startDate") return { from, months: Number(months) };
  const start = { day: Number(day), month: Number(month) };
  return Number.isInteger(start.day) &&
    start.day >= 1 &&
    start.day <= mostLeaveYearDay
    ? start
    : undefined;
}

/** Whether `a` and `b` start a Leave year alike. */
export const sameLeaveYearStart = (a: LeaveYear, b: LeaveYear) =>
  a.from === "startDate"
    ? b.from === "startDate" && a.months === b.months
    : b.from !== "startDate" && a.day === b.day && a.month === b.month;

/**
 * A Leave year's start as the pages say it: "1 January", "On each Worker’s
 * Start date", "6 months after each Worker’s Start date".
 */
export function leaveYearText(leaveYear: LeaveYear) {
  if (leaveYear.from !== "startDate") {
    return `${leaveYear.day} ${monthNames[leaveYear.month - 1]}`;
  }
  const { months } = leaveYear;
  return months === 0
    ? "On each Worker’s Start date"
    : `${months} ${months === 1 ? "month" : "months"} after each Worker’s Start date`;
}

/** The same after "starts it": "on 1 January", "on each Worker’s Start date". */
export const startsItText = (leaveYear: LeaveYear) =>
  leaveYear.from === "startDate"
    ? leaveYearText(leaveYear).replace(/^On/, "on")
    : `on ${leaveYearText(leaveYear)}`;
