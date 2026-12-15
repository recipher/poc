// @vitest-environment node
import { describe, expect, it } from "vitest";

import { missingDays, type MissingDaysInput } from "./missing-days.ts";
import type { TimeOffState } from "./time-off.ts";
import type { WorkingCalendar } from "./working-days.ts";

// Which of a Worker's days are Missing (ADRs 0076, 0077): those needing a
// record, with none, from 12:00 UTC the day after. Worked out on a fixed
// clock around the week of Monday 15 June 2026.

/** Monday to Friday, with nothing else on it. */
const calendar = (
  overrides: Partial<WorkingCalendar> = {},
): WorkingCalendar => ({
  workingWeek: [1, 2, 3, 4, 5],
  holidays: {},
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
  ...overrides,
});

// Noon UTC on Saturday 20 June 2026: Friday 19 June has just turned.
const saturdayNoon = new Date("2026-06-20T12:00:00Z");

/** A Worker Required from Monday 15 June, employed long before, recording nothing. */
const input = (
  overrides: Partial<MissingDaysInput> = {},
): MissingDaysInput => ({
  timesheet: { state: "required", from: "2026-06-15" },
  startDate: "2020-01-01",
  leavingDate: null,
  calendar: calendar(),
  timeOff: [],
  recorded: [],
  now: saturdayNoon,
  ...overrides,
});

const week = [
  "2026-06-15",
  "2026-06-16",
  "2026-06-17",
  "2026-06-18",
  "2026-06-19",
];

describe("a Worker's Missing days", () => {
  it("are the Working days gone since the Required date with no record", () => {
    expect(missingDays(input())).toEqual(week);
  });

  it("start on the latest of the Required date and the Start date", () => {
    expect(
      missingDays(
        input({ timesheet: { state: "required", from: "2026-06-17" } }),
      ),
    ).toEqual(week.slice(2));
    expect(missingDays(input({ startDate: "2026-06-18" }))).toEqual(
      week.slice(3),
    );
  });

  it("end on the Leaving date", () => {
    expect(missingDays(input({ leavingDate: "2026-06-16" }))).toEqual(
      week.slice(0, 2),
    );
  });

  it("start no earlier than `since`, when asked only for those since a day", () => {
    expect(missingDays(input({ since: "2026-06-18" }))).toEqual(week.slice(3));
    expect(missingDays(input({ since: "2026-06-01" }))).toEqual(week);
    expect(missingDays(input({ since: "2026-06-22" }))).toEqual([]);
  });

  it("are none while the Timesheet is Optional or Off, or Required from a date to come", () => {
    expect(missingDays(input({ timesheet: { state: "optional" } }))).toEqual(
      [],
    );
    expect(missingDays(input({ timesheet: { state: "off" } }))).toEqual([]);
    expect(
      missingDays(
        input({ timesheet: { state: "required", from: "2026-07-01" } }),
      ),
    ).toEqual([]);
  });

  it("skip days that aren't Working days: the weekend, a Holiday and a Closure", () => {
    expect(
      missingDays(
        input({
          now: new Date("2026-06-23T12:00:00Z"),
          calendar: calendar({
            holidays: { "2026-06-16": "Midsummer" },
            closures: { "2026-06-17": "Shutdown" },
          }),
        }),
      ),
    ).toEqual(["2026-06-15", "2026-06-18", "2026-06-19", "2026-06-22"]);
  });

  it("take a Floating Holiday or a Worked Holiday as a Working day", () => {
    expect(
      missingDays(
        input({
          calendar: calendar({
            floatingHolidays: { "2026-06-16": "Midsummer" },
            workedHolidays: { "2026-06-17": "Founders' Day" },
          }),
        }),
      ),
    ).toEqual(week);
  });

  it("turn Missing at 12:00 UTC the day after, when the day has ended everywhere", () => {
    expect(
      missingDays(input({ now: new Date("2026-06-17T11:59:59Z") })),
    ).toEqual(["2026-06-15"]);
    expect(
      missingDays(input({ now: new Date("2026-06-17T12:00:00Z") })),
    ).toEqual(["2026-06-15", "2026-06-16"]);
  });

  it("leave out a day recorded with Stretches or marked Not worked, but not one emptied", () => {
    expect(
      missingDays(
        input({
          recorded: [
            {
              date: "2026-06-15",
              stretches: [{ start: "09:00", end: "17:00" }],
              notWorked: false,
            },
            { date: "2026-06-16", stretches: [], notWorked: true },
            { date: "2026-06-17", stretches: [], notWorked: false },
          ],
        }),
      ),
    ).toEqual(week.slice(2));
  });

  it("leave out a day met only by its own Stretch, not the night shift before running into it", () => {
    expect(
      missingDays(
        input({
          recorded: [
            {
              date: "2026-06-15",
              stretches: [{ start: "22:00", end: "06:00" }],
              notWorked: false,
            },
          ],
        }),
      ),
    ).toEqual(week.slice(1));
  });
});

/** Time off from `firstDay` to `lastDay`, whole days, in `state`. */
const off = (
  firstDay: string,
  lastDay: string | null,
  state: TimeOffState = "approved",
  halves: { startsAfternoon?: boolean; endsMorning?: boolean } = {},
) => ({
  firstDay,
  lastDay,
  startsAfternoon: halves.startsAfternoon ?? false,
  endsMorning: halves.endsMorning ?? false,
  state,
});

describe("a day of Time off", () => {
  it("needs no record when Time off covers it whole", () => {
    expect(
      missingDays(input({ timeOff: [off("2026-06-16", "2026-06-17")] })),
    ).toEqual(["2026-06-15", "2026-06-18", "2026-06-19"]);
  });

  it("is covered by the dates Time off runs between, a Holiday inside it included, never by its counted days", () => {
    const midsummer = calendar({ holidays: { "2026-06-16": "Midsummer" } });
    expect(
      missingDays(
        input({
          timeOff: [off("2026-06-15", "2026-06-19")],
          calendar: midsummer,
        }),
      ),
    ).toEqual([]);
    // The Holiday removed later: the day in the middle is still covered.
    expect(
      missingDays(input({ timeOff: [off("2026-06-15", "2026-06-19")] })),
    ).toEqual([]);
  });

  it("still needs a record with only a Half day off", () => {
    expect(
      missingDays(
        input({
          timeOff: [
            off("2026-06-15", "2026-06-16", "approved", { endsMorning: true }),
            off("2026-06-18", "2026-06-18", "approved", {
              startsAfternoon: true,
            }),
          ],
        }),
      ),
    ).toEqual(["2026-06-16", "2026-06-17", "2026-06-18", "2026-06-19"]);
  });

  it("needs none with its morning and afternoon off from two pieces of Time off", () => {
    expect(
      missingDays(
        input({
          timeOff: [
            off("2026-06-15", "2026-06-16", "approved", { endsMorning: true }),
            off("2026-06-16", "2026-06-16", "recorded", {
              startsAfternoon: true,
            }),
          ],
        }),
      ),
    ).toEqual(["2026-06-17", "2026-06-18", "2026-06-19"]);
  });

  it("is covered by Requested Leave, and not by Leave Declined or Cancelled", () => {
    expect(
      missingDays(
        input({ timeOff: [off("2026-06-15", "2026-06-16", "requested")] }),
      ),
    ).toEqual(week.slice(2));
    expect(
      missingDays(
        input({
          timeOff: [
            off("2026-06-15", "2026-06-16", "declined"),
            off("2026-06-17", "2026-06-18", "cancelled"),
          ],
        }),
      ),
    ).toEqual(week);
  });

  it("is covered by Open Absence from its first day on, and only to its end once it's given one", () => {
    expect(
      missingDays(input({ timeOff: [off("2026-06-17", null, "recorded")] })),
    ).toEqual(week.slice(0, 2));
    expect(
      missingDays(
        input({ timeOff: [off("2026-06-17", "2026-06-17", "recorded")] }),
      ),
    ).toEqual(["2026-06-15", "2026-06-16", "2026-06-18", "2026-06-19"]);
  });
});
