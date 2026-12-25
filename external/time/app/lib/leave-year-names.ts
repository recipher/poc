/**
 * How a Leave year, and the days carried from one, are named: the one place
 * the pages, the Tools and the Carry-over reminder's Leave year go by. A
 * Worker's Leave years may start on any day, two may start in one calendar
 * year (ADR 0106), and one may be cut down, so each is named by its dates.
 * Pure and client-safe.
 */
import type { CarryOver, CarryOverPart } from "./carry-overs.ts";
import { lastDayWithin, partsOf, shortDayText } from "./days.ts";
import type { LeaveYearBounds } from "./leave-year.ts";

/** A Leave year's dates: "15 Jul 2026 – 14 Jul 2027". */
export const leaveYearDatesText = ({ start, end }: LeaveYearBounds) =>
  `${shortDayText(start)} – ${shortDayText(end)}`;

/** The calendar year a Leave year from 1 January to 31 December is. */
const calendarYearOf = ({ start, end }: LeaveYearBounds) => {
  const { year } = partsOf(end);
  return start === `${year}-01-01` && end === `${year}-12-31`
    ? `${year}`
    : undefined;
};

/**
 * What the Assistant calls a Leave year: "2026" for one from 1 January to
 * 31 December, any other by its dates.
 */
export const leaveYearName = (bounds: LeaveYearBounds) =>
  calendarYearOf(bounds) ?? leaveYearDatesText(bounds);

/**
 * What's shown in the page's words: "Leave year 1 Jan 2026 – 31 Dec 2026",
 * or where two or more share its `:year` (ADR 0106), each.
 */
export function leaveYearsText(shown: readonly LeaveYearBounds[]) {
  const each = shown.map(leaveYearDatesText);
  return each.length === 1
    ? `Leave year ${each[0]!}`
    : `Leave years ${each.slice(0, -1).join(", ")} and ${each.at(-1)!}`;
}

/**
 * What a page says beside Leave years that go by the Worker's Start date
 * (`goByStartDate`), to them or `forApprover`: "Your Leave year goes by your
 * Start date, 15 Jan 2024".
 */
export const byStartDateText = (startDate: string, forApprover: boolean) =>
  `${forApprover ? "Their Leave year goes by their" : "Your Leave year goes by your"} Start date, ${shortDayText(startDate)}`;

/**
 * The Leave year the days of `part` of `carryOver` were left in: the one
 * `carryOver` closed, unless the part passed through from one before.
 */
export function carriedYearOf(
  { carriedFrom, carriedTo }: Pick<CarryOverPart, "carriedFrom" | "carriedTo">,
  {
    yearFirstDay,
    yearLastDay,
  }: Pick<CarryOver, "yearFirstDay" | "yearLastDay">,
): LeaveYearBounds {
  if (carriedFrom === undefined || carriedFrom === yearFirstDay) {
    return { start: yearFirstDay, end: yearLastDay };
  }
  return {
    start: carriedFrom,
    // A part always comes from a Carry-over that says where its year ended:
    // without one, the twelve months are the nearest there is.
    end: carriedTo ?? lastDayWithin(carriedFrom, { count: 1, unit: "years" }),
  };
}

/**
 * The Leave year days were left in, after "carried from" or "from": "2026",
 * or for any but one from 1 January to 31 December, "the year to 14 Jul
 * 2027". The Inbox words the reminder the same.
 */
export const carriedYearText = (leftIn: LeaveYearBounds) =>
  calendarYearOf(leftIn) ?? `the year to ${shortDayText(leftIn.end)}`;
