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

/**
 * A Leave year's start as the pages say it: "1 January", "each Worker’s
 * Start date", "6 months after each Worker’s Start date".
 */
export function leaveYearText(leaveYear: LeaveYear) {
  if (leaveYear.from !== "startDate") {
    return `${leaveYear.day} ${monthNames[leaveYear.month - 1]}`;
  }
  const { months } = leaveYear;
  const after =
    months === 0 ? "" : `${months} ${months === 1 ? "month" : "months"} after `;
  return `${after}each Worker’s Start date`;
}
