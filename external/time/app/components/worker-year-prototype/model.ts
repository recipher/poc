/** PROTOTYPE, throwaway: made-up Workers, in memory, and their Leave years. */
import type { Flag } from "@poc/ui/components/flag";

import { type Balance, entitlementOf } from "../../lib/balances";
import { addDays, dayNumber, isoFrom, partsOf } from "../../lib/days";
import type { TimeOffState } from "../../lib/time-off";
import { countTimeOffIn } from "../../lib/time-off";
import type { WorkingCalendar } from "../../lib/working-days";

export const today = "2026-12-24";

export interface Step {
  /** Length of service, in whole months. */
  months: number;
  amount: number;
}
export interface Person {
  key: string;
  scenario: string;
  name: string;
  role: string;
  country: Parameters<typeof Flag>[0]["country"];
  start: string;
  serviceDate?: string;
  leaveYear: { fixed: [month: number, day: number] } | { offset: number };
  /** Closed years drawn by an earlier setting, before the Policy changed. */
  closedAs?: { start: string; end: string }[];
  allowance: number;
  steps: Step[];
  waitingMonths?: number;
  timeOff: { id: string; first: string; last: string; state: TimeOffState }[];
  /** The days the form opens with. */
  asks: [string, string];
  /** The Leave year the page opens on, where it isn't today's. */
  opens?: number;
}
const run = (first: number, every: number, from: number, to: number): Step[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    months: first + every * i,
    amount: from + i,
  }));
const japan = {
  country: "JP" as const,
  leaveYear: { offset: 6 },
  allowance: 10,
  steps: [
    { months: 18, amount: 11 },
    { months: 30, amount: 12 },
    { months: 42, amount: 14 },
    { months: 54, amount: 16 },
    { months: 66, amount: 18 },
    { months: 78, amount: 20 },
  ],
  waitingMonths: 6,
};
export const people: Person[] = [
  {
    ...japan,
    key: "step",
    scenario: "Own year, a Step next year (Japan)",
    name: "Kenji Sato",
    role: "Engineer",
    start: "2024-01-15",
    timeOff: [
      { id: "k1", first: "2026-08-10", last: "2026-08-14", state: "approved" },
      { id: "k2", first: "2027-03-29", last: "2027-03-30", state: "requested" },
    ],
    asks: ["2027-07-12", "2027-07-20"],
  },
  {
    ...japan,
    key: "first",
    scenario: "First part year gives nothing (Japan)",
    name: "Aiko Mori",
    role: "Designer",
    start: "2026-10-01",
    timeOff: [],
    asks: ["2027-03-30", "2027-04-02"],
  },
  {
    key: "fixed",
    scenario: "1 January year, a Step partway through the next (UK)",
    name: "Priya Shah",
    role: "Account manager",
    country: "GB",
    start: "2022-07-01",
    leaveYear: { fixed: [1, 1] },
    allowance: 25,
    steps: run(12, 12, 26, 30),
    timeOff: [
      { id: "p1", first: "2026-07-06", last: "2026-07-24", state: "approved" },
      { id: "p2", first: "2026-12-28", last: "2026-12-29", state: "approved" },
    ],
    asks: ["2026-12-30", "2027-01-08"],
  },
  {
    key: "service",
    scenario: "Earlier service, a Step partway through this year (Austria)",
    name: "Lukas Gruber",
    role: "Technician",
    country: "AT",
    start: "2024-09-14",
    serviceDate: "2002-03-01",
    leaveYear: { offset: 0 },
    allowance: 30,
    steps: [{ months: 300, amount: 36 }],
    timeOff: [
      { id: "l1", first: "2026-10-19", last: "2026-10-30", state: "approved" },
    ],
    asks: ["2027-01-11", "2027-01-22"],
  },
  {
    key: "moved",
    scenario: "Policy switched: two Leave years start in 2025 (South Korea)",
    name: "Min-jun Park",
    role: "Analyst",
    country: "KR",
    start: "2025-03-01",
    leaveYear: { offset: 0 },
    closedAs: [{ start: "2025-01-01", end: "2025-12-31" }],
    allowance: 15,
    steps: run(36, 24, 16, 25),
    timeOff: [
      { id: "m1", first: "2025-08-04", last: "2025-08-08", state: "approved" },
      { id: "m2", first: "2026-02-19", last: "2026-02-20", state: "approved" },
      { id: "m3", first: "2026-09-21", last: "2026-09-23", state: "approved" },
    ],
    asks: ["2027-02-25", "2027-03-03"],
    opens: 2025,
  },
];

export const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: { "2026-12-25": "Christmas Day", "2027-01-01": "New Year’s Day" },
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};

/** `months` on from `date`, or the last day of a month without it. */
export function addMonths(date: string, months: number) {
  const { year, month, day } = partsOf(date);
  const last = partsOf(isoFrom(year, month + months + 1, 0)).day;
  return isoFrom(year, month + months, Math.min(day, last));
}
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const days = (n: number) => plural(n, "day");
export const lengthText = (months: number) =>
  [
    months >= 12 && plural(Math.floor(months / 12), "year"),
    months % 12 > 0 && plural(months % 12, "month"),
  ]
    .filter(Boolean)
    .join(" ") || "less than a month";
/** "2 years 6 months’ service". */
export const serviceText = (months: number) => {
  const text = lengthText(months);
  return `${text}${text.endsWith("s") ? "’" : "’s"} service`;
};
export const serviceFrom = (person: Person) =>
  person.serviceDate ?? person.start;
export function serviceOn(person: Person, date: string) {
  let months = 0;
  while (addMonths(serviceFrom(person), months + 1) <= date) months += 1;
  return months;
}

export interface Year {
  id: string;
  /** The `:year` that names it. */
  year: number;
  start: string;
  end: string;
  ended: boolean;
  /** The Leave year it was cut down from, where the start moved. */
  cutFrom?: { start: string; end: string };
  allowance: number;
  /** The Step behind the Allowance, and the day it's reached. */
  step?: Step & { on: string };
  /** Whether that Step is reached after the year's first day. */
  within: boolean;
  /** Whether it's reached within the year, and still to come. */
  toCome: boolean;
  balance: Balance;
}

export function yearsOf(person: Person): Year[] {
  const boundOf = (n: number) => {
    if ("offset" in person.leaveYear) {
      const { offset } = person.leaveYear;
      return addMonths(person.start, offset + 12 * (n - (offset > 0 ? 1 : 0)));
    }
    const [month, day] = person.leaveYear.fixed;
    const { year } = partsOf(person.start);
    const back = isoFrom(year, month, day) > person.start ? 1 : 0;
    return isoFrom(year + n - back, month, day);
  };
  const closed = person.closedAs ?? [];
  const lastClosed = closed.at(-1)?.end ?? "";
  const drawn = Array.from({ length: 14 }, (_, n) => ({
    start: boundOf(n),
    end: addDays(boundOf(n + 1), -1),
  })).filter(({ end }) => end > lastClosed);
  return [...closed, ...drawn].map((whole) => {
    const cut = whole.end > lastClosed && whole.start <= lastClosed;
    const start = cut ? addDays(lastClosed, 1) : whole.start;
    const { end } = whole;
    const step = person.steps
      .map((step) => ({
        ...step,
        on: addMonths(serviceFrom(person), step.months),
      }))
      .filter(({ on }) => on <= end)
      .at(-1);
    const allowance = step?.amount ?? person.allowance;
    const entitlement = entitlementOf({
      allowance,
      bounds: whole,
      employment: { startDate: cut ? start : person.start },
      waitingPeriod: person.waitingMonths
        ? {
            length: person.waitingMonths,
            unit: "months",
            variant: "nothingUntilEnd",
          }
        : null,
    });
    // Nothing to earn, so no "Earned so far 0 of 0".
    if (entitlement.days === 0) delete entitlement.shares;
    const sum = (state: (s: TimeOffState, date: string) => boolean) =>
      person.timeOff.reduce(
        (total, off) =>
          total +
          countTimeOffIn("days", calendar, {
            firstDay: off.first,
            lastDay: off.last,
            startsAfternoon: false,
            endsMorning: false,
          })
            .days.filter(
              ({ date }) =>
                date >= start && date <= end && state(off.state, date),
            )
            .reduce((n, { amount }) => n + amount, 0),
        0,
      );
    const taken = sum((s, date) => s !== "requested" && date < today);
    const booked = sum((s, date) => s !== "requested" && date >= today);
    const awaiting = sum((s) => s === "requested");
    const { year } = partsOf(whole.start);
    return {
      id: start,
      year,
      start,
      end,
      ended: end < today,
      ...(cut ? { cutFrom: whole } : {}),
      allowance,
      ...(step ? { step } : {}),
      within: step !== undefined && step.on > start,
      toCome: step !== undefined && step.on > start && step.on > today,
      balance: {
        type: { id: "annual", name: "Annual leave", family: "leave" },
        unit: "days",
        year,
        bounds: { start, end },
        entitlement,
        taken,
        booked,
        awaiting,
        left: entitlement.days - taken - booked - awaiting,
      },
    };
  });
}
export const current = (years: readonly Year[]) =>
  years.find(({ start, end }) => start <= today && end >= today)!;
export const after = (years: readonly Year[], year: Year) =>
  years[years.indexOf(year) + 1];
/** The first Leave year after `year` that gives more by a Step. */
export const nextRise = (years: readonly Year[], year: Year) =>
  years
    .slice(years.indexOf(year) + 1)
    .find(({ allowance }) => allowance > year.allowance);
/** Where `date` falls across `from`–`to`, 0 to 1. */
export const along = (date: string, from: string, to: string) =>
  (dayNumber(date) - dayNumber(from)) / (dayNumber(to) + 1 - dayNumber(from));
export const startsText = (person: Person) =>
  "offset" in person.leaveYear
    ? person.leaveYear.offset === 0
      ? "on the anniversary of the Start date"
      : `${plural(person.leaveYear.offset, "month")} after the anniversary of the Start date`
    : "on the same day for everyone";
