import {
  isCountedInMonths,
  periodMonths,
  type PayDateStructure,
  type PayFrequency,
} from "../pay-groups";
import { addDays, dayNumber, isoFrom, monthEnd, partsOf } from "./days";

/**
 * A Pay period, known within its Pay group by its first day, with
 * its last: both ISO dates.
 */
export interface PayPeriod {
  first: string;
  last: string;
}

/** What a Pay group's Pay periods follow: its frequency and Period start. */
export type PayPeriodStructure = Pick<
  PayDateStructure,
  "frequency" | "periodStart"
>;

/** The length in days of a counted frequency's periods. */
const countedDays = { weekly: 7, fortnightly: 14, "four-weekly": 28 } as const;

/**
 * The Pay period containing `date`. Monthly ones are calendar months,
 * Semi-monthly ones the 1st to the 15th and the 16th to the month's end,
 * and the others run back to back from the Period start, before it and
 * after: Weekly, Fortnightly and Four-weekly ones in days, and Quarterly,
 * Half-yearly and Annually ones in whole months from a Period start on the
 * 1st of a month (ADR 0090).
 */
export function payPeriodContaining(
  { frequency, periodStart }: PayPeriodStructure,
  date: string,
): PayPeriod {
  const { year, month, day } = partsOf(date);
  switch (frequency) {
    case "monthly":
      return { first: isoFrom(year, month, 1), last: monthEnd(date) };
    case "semi-monthly":
      return day <= 15
        ? { first: isoFrom(year, month, 1), last: isoFrom(year, month, 15) }
        : { first: isoFrom(year, month, 16), last: monthEnd(date) };
    default: {
      if (periodStart === null) {
        throw new Error(`A ${frequency} Pay group needs a Period start`);
      }
      if (isCountedInMonths(frequency)) {
        const length = periodMonths[frequency];
        const start = partsOf(periodStart);
        const offset = Math.floor(
          (year * 12 + month - (start.year * 12 + start.month)) / length,
        );
        const firstMonth = start.month + offset * length;
        return {
          first: isoFrom(start.year, firstMonth, 1),
          last: isoFrom(start.year, firstMonth + length, 0),
        };
      }
      const length = countedDays[frequency];
      const offset = Math.floor(
        (dayNumber(date) - dayNumber(periodStart)) / length,
      );
      const first = addDays(periodStart, offset * length);
      return { first, last: addDays(first, length - 1) };
    }
  }
}

/**
 * The Pay periods from the one containing `from` to the one containing
 * `to`, in order: none when `to` is before `from`'s period.
 */
export function payPeriodsFromTo(
  structure: PayPeriodStructure,
  from: string,
  to: string,
): PayPeriod[] {
  const periods: PayPeriod[] = [];
  let period = payPeriodContaining(structure, from);
  while (period.first <= to) {
    periods.push(period);
    period = payPeriodContaining(structure, addDays(period.last, 1));
  }
  return periods;
}

/** Today's date in UTC, as an ISO date: the day Schedules count from. */
export const todayInUtc = () => new Date().toISOString().slice(0, 10);

/**
 * The Pay periods a Pay group may have Schedules for, from `today`: from
 * the one containing it to the last starting by the end of next calendar
 * year.
 */
export function schedulablePayPeriods(
  structure: PayPeriodStructure,
  today: string,
): PayPeriod[] {
  const { year } = partsOf(today);
  return payPeriodsFromTo(structure, today, isoFrom(year + 1, 12, 31));
}

const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * A Pay period by its dates, never a number: Monthly `Mar 2027`,
 * Semi-monthly `1–15 Mar 2027`, Quarterly, Half-yearly and Annually by
 * their first and last months, `Jan – Mar 2027`, `Apr 2027 – Mar 2028`,
 * and a calendar year `2027`, and the others by their range, `5–18 Jan
 * 2026`, `26 Jan – 1 Feb 2026`, `29 Dec 2025 – 11 Jan 2026`.
 */
export function payPeriodLabel(
  { first, last }: PayPeriod,
  frequency: PayFrequency,
): string {
  const start = partsOf(first);
  const end = partsOf(last);
  const monthOf = ({ month }: { month: number }) => monthNames[month - 1]!;
  if (frequency === "monthly") return `${monthOf(start)} ${start.year}`;
  if (isCountedInMonths(frequency)) {
    if (start.year !== end.year) {
      return `${monthOf(start)} ${start.year} – ${monthOf(end)} ${end.year}`;
    }
    if (start.month === 1 && end.month === 12) return `${start.year}`;
    return `${monthOf(start)} – ${monthOf(end)} ${end.year}`;
  }
  if (start.year !== end.year) {
    return `${start.day} ${monthOf(start)} ${start.year} – ${end.day} ${monthOf(end)} ${end.year}`;
  }
  if (start.month !== end.month) {
    return `${start.day} ${monthOf(start)} – ${end.day} ${monthOf(end)} ${end.year}`;
  }
  return `${start.day}–${end.day} ${monthOf(end)} ${end.year}`;
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/**
 * A Schedule's date as the grid shows it, `Wed 30 Dec`: its row's period
 * gives the year. Fixed to one locale and time zone, so the server and the
 * browser render the same text.
 */
export const dayLabel = (iso: string) =>
  dayFormat.format(new Date(`${iso}T00:00:00Z`));
