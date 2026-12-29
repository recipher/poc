// @vitest-environment node
import type { SnapshotHoliday } from "@poc/events";
import { mondayToFriday } from "@poc/ui/lib/working-weeks";
import { describe, expect, it } from "vitest";

import {
  dayOf,
  workingCalendarOf,
  type WorkingCalendarInput,
  workingDaysBetween,
} from "./working-days.ts";

// A Worker's Working days (ADR 0066): their Country's Working week,
// less their Country's and Region's Holidays and the Closures of the Legal
// Entity of their Pay group, plus its Worked Holidays only when the Legal
// Entity is in their Country (ADR 0082).

const christmas: SnapshotHoliday = {
  name: "Christmas Day",
  date: "2026-12-25",
  regions: [],
};
const boxingDay: SnapshotHoliday = {
  name: "Boxing Day",
  date: "2026-12-26",
  observed: "2026-12-28",
  regions: [],
};
const stAndrews: SnapshotHoliday = {
  name: "St Andrew's Day",
  date: "2026-11-30",
  regions: ["GB-SCT"],
};

/** A Worker in England paid by a Legal Entity in Great Britain, and its calendar. */
const input = (
  overrides: Partial<WorkingCalendarInput> = {},
): WorkingCalendarInput => ({
  worker: { country: "GB", region: "GB-ENG" },
  legalEntity: {
    country: "GB",
    closures: [],
    workedHolidays: [],
  },
  workingWeek: mondayToFriday,
  holidaysFloat: false,
  countryYears: [
    { country: "GB", year: 2026, holidays: [christmas, boxingDay, stAndrews] },
  ],
  ...overrides,
});

const dayIn = (overrides: Partial<WorkingCalendarInput>, date: string) =>
  dayOf(workingCalendarOf(input(overrides)), date);

describe("A Worker's day", () => {
  it("is a Working day inside their Working week", () => {
    expect(dayIn({}, "2026-12-23")).toEqual({ kind: "working" });
  });

  it("is a weekend day outside it", () => {
    expect(dayIn({}, "2026-12-27")).toEqual({ kind: "weekend" });
  });

  it("follows their Country's Working week, not Monday to Friday", () => {
    const sundayToThursday = { workingWeek: [7, 1, 2, 3, 4] as const };
    expect(dayIn(sundayToThursday, "2026-12-27")).toEqual({ kind: "working" });
    expect(dayIn(sundayToThursday, "2026-12-18")).toEqual({ kind: "weekend" });
  });

  it("is a Holiday, by name, on a Holiday of their whole Country", () => {
    expect(dayIn({}, "2026-12-25")).toEqual({
      kind: "holiday",
      name: "Christmas Day",
    });
  });

  it("is a Holiday on its Observed date, not its own", () => {
    expect(dayIn({}, "2026-12-28")).toEqual({
      kind: "holiday",
      name: "Boxing Day",
    });
    expect(dayIn({}, "2026-12-26")).toEqual({ kind: "weekend" });
  });

  it("is a Holiday of their own Region, and not of another", () => {
    expect(
      dayIn({ worker: { country: "GB", region: "GB-SCT" } }, "2026-11-30"),
    ).toEqual({ kind: "holiday", name: "St Andrew's Day" });
    expect(dayIn({}, "2026-11-30")).toEqual({ kind: "working" });
  });

  it("is a Working day on another Country's Holiday", () => {
    expect(
      dayIn(
        {
          worker: { country: "NL", region: null },
          countryYears: [
            { country: "GB", year: 2026, holidays: [christmas] },
            { country: "NL", year: 2026, holidays: [] },
          ],
        },
        "2026-12-25",
      ),
    ).toEqual({ kind: "working" });
  });

  it("goes by the Working week alone in a year with no Country-year held", () => {
    const none = { countryYears: [] };
    expect(dayIn(none, "2026-12-25")).toEqual({ kind: "working" });
    expect(dayIn(none, "2026-12-26")).toEqual({ kind: "weekend" });
  });

  it("is a Closure, by name, on their Legal Entity's Closure", () => {
    const legalEntity = {
      country: "GB" as const,
      closures: [
        { date: "2026-12-24", name: "Christmas shutdown" },
        { date: "2026-12-29", name: null },
      ],
      workedHolidays: [],
    };
    expect(dayIn({ legalEntity }, "2026-12-24")).toEqual({
      kind: "closure",
      name: "Christmas shutdown",
    });
    expect(dayIn({ legalEntity }, "2026-12-29")).toEqual({
      kind: "closure",
      name: null,
    });
  });

  it("is a Closure of their Legal Entity wherever it is, so a Misassigned Worker keeps it", () => {
    expect(
      dayIn(
        {
          worker: { country: "NL", region: null },
          countryYears: [],
          legalEntity: {
            country: "GB",
            closures: [{ date: "2026-12-24", name: "Christmas shutdown" }],
            workedHolidays: [],
          },
        },
        "2026-12-24",
      ),
    ).toEqual({ kind: "closure", name: "Christmas shutdown" });
  });

  it("is a Closure even on a Holiday, and on a Worked Holiday", () => {
    const legalEntity = {
      country: "GB" as const,
      closures: [{ date: "2026-12-25", name: "Christmas shutdown" }],
      workedHolidays: ["2026-12-25"],
    };
    expect(dayIn({ legalEntity }, "2026-12-25")).toEqual({
      kind: "closure",
      name: "Christmas shutdown",
    });
  });

  it("is a weekend day even on a Closure", () => {
    const legalEntity = {
      country: "GB" as const,
      closures: [{ date: "2026-12-27", name: "Christmas shutdown" }],
      workedHolidays: [],
    };
    expect(dayIn({ legalEntity }, "2026-12-27")).toEqual({ kind: "weekend" });
  });

  it("is a Working day, saying why, on a Holiday their Legal Entity in their Country works", () => {
    const legalEntity = {
      country: "GB" as const,
      closures: [],
      workedHolidays: ["2026-12-28"],
    };
    expect(dayIn({ legalEntity }, "2026-12-28")).toEqual({
      kind: "working",
      workedHoliday: "Boxing Day",
    });
  });

  it("is still a Holiday when their Legal Entity works it from another Country, as for a Misassigned Worker", () => {
    expect(
      dayIn(
        {
          legalEntity: {
            country: "NL",
            closures: [],
            workedHolidays: ["2026-12-25"],
          },
        },
        "2026-12-25",
      ),
    ).toEqual({ kind: "holiday", name: "Christmas Day" });
  });

  it("has no Legal Entity's in no Pay group, or one Time doesn't hold or is Archived", () => {
    expect(dayIn({ legalEntity: null }, "2026-12-24")).toEqual({
      kind: "working",
    });
  });
});

// Under Floating (ADR 0078), every one of the Worker's Holidays is a
// Working day, labelled with its name; Closures stay closures, and Worked
// Holidays change nothing.
describe("A Worker's day when their Holidays float", () => {
  const floating = { holidaysFloat: true };

  it("is a Working day, by name, on a Holiday of their whole Country", () => {
    expect(dayIn(floating, "2026-12-25")).toEqual({
      kind: "working",
      floatingHoliday: "Christmas Day",
    });
  });

  it("is a Working day on a Holiday's Observed date, and a weekend day on its own", () => {
    expect(dayIn(floating, "2026-12-28")).toEqual({
      kind: "working",
      floatingHoliday: "Boxing Day",
    });
    expect(dayIn(floating, "2026-12-26")).toEqual({ kind: "weekend" });
  });

  it("is a Working day on a Holiday of their own Region, and plain on another's", () => {
    expect(
      dayIn(
        { ...floating, worker: { country: "GB", region: "GB-SCT" } },
        "2026-11-30",
      ),
    ).toEqual({ kind: "working", floatingHoliday: "St Andrew's Day" });
    expect(dayIn(floating, "2026-11-30")).toEqual({ kind: "working" });
  });

  it("is still a Closure on a Holiday their Legal Entity closes", () => {
    const legalEntity = {
      country: "GB" as const,
      closures: [{ date: "2026-12-25", name: "Christmas shutdown" }],
      workedHolidays: [],
    };
    expect(dayIn({ ...floating, legalEntity }, "2026-12-25")).toEqual({
      kind: "closure",
      name: "Christmas shutdown",
    });
  });

  it("is the same Floating Holiday whether their Legal Entity works it or not", () => {
    const legalEntity = {
      country: "GB" as const,
      closures: [],
      workedHolidays: ["2026-12-25"],
    };
    expect(dayIn({ ...floating, legalEntity }, "2026-12-25")).toEqual({
      kind: "working",
      floatingHoliday: "Christmas Day",
    });
  });
});

describe("A Worker's Working days from one day to another", () => {
  const workingDaysIn = (
    overrides: Partial<WorkingCalendarInput>,
    from: string,
    to: string,
  ) => workingDaysBetween(workingCalendarOf(input(overrides)), from, to);

  it("are the days of their Working week, both ends included, in order", () => {
    expect(workingDaysIn({}, "2026-12-16", "2026-12-22")).toEqual([
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-21",
      "2026-12-22",
    ]);
  });

  it("leave out their Holidays and their Legal Entity's Closures", () => {
    const legalEntity = {
      country: "GB" as const,
      closures: [{ date: "2026-12-29", name: "Christmas shutdown" }],
      workedHolidays: [],
    };
    expect(workingDaysIn({ legalEntity }, "2026-12-24", "2026-12-30")).toEqual([
      "2026-12-24",
      "2026-12-30",
    ]);
  });

  it("keep a Holiday their Legal Entity works, and their Floating Holidays", () => {
    const legalEntity = {
      country: "GB" as const,
      closures: [],
      workedHolidays: ["2026-12-25"],
    };
    expect(workingDaysIn({ legalEntity }, "2026-12-25", "2026-12-28")).toEqual([
      "2026-12-25",
    ]);
    expect(
      workingDaysIn({ holidaysFloat: true }, "2026-12-25", "2026-12-28"),
    ).toEqual(["2026-12-25", "2026-12-28"]);
  });

  it("are none when the last day is before the first", () => {
    expect(workingDaysIn({}, "2026-12-22", "2026-12-21")).toEqual([]);
  });
});
