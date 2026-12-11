import { describe, expect, it } from "vitest";

import {
  calendarDayOf,
  calendarSpan,
  monthDays,
  shortPeriodLabel,
} from "./calendar";
import type { Calendar, PlacedParty } from "./schedule";

// An invented calendar: Fri 26 Mar 2027 is Good Friday in GB and Ireland,
// Tue 30 Nov St Andrew's Day in Scotland alone; Ireland works Mon–Thu.
const calendar: Calendar = {
  workingWeeks: [{ country: "IE", days: [1, 2, 3, 4] }],
  countryYears: [
    {
      country: "GB",
      year: 2027,
      holidays: [
        { name: "Good Friday", date: "2027-03-26", regions: [] },
        { name: "St Andrew’s Day", date: "2027-11-30", regions: ["GB-SCT"] },
        {
          name: "Boxing Day",
          date: "2027-12-26",
          observed: "2027-12-28",
          regions: [],
        },
      ],
    },
    {
      country: "IE",
      year: 2027,
      holidays: [{ name: "Good Friday", date: "2027-03-26", regions: [] }],
    },
  ],
};

const parties: PlacedParty[] = [
  { party: "legalEntity", id: "le", country: "GB", region: "GB-SCT" },
  { party: "account", id: "ac", country: "GB", region: null },
  { party: "payrollProvider", id: "pp", country: "IE", region: null },
];

describe("a calendar day", () => {
  it("shows a Holiday once, with the Parties that keep it", () => {
    expect(calendarDayOf(calendar, parties, "2027-03-26").holidays).toEqual([
      {
        name: "Good Friday",
        parties: ["legalEntity", "account", "payrollProvider"],
      },
    ]);
  });

  it("shows a Region's Holiday for the Parties in that Region alone", () => {
    expect(calendarDayOf(calendar, parties, "2027-11-30")).toEqual({
      holidays: [{ name: "St Andrew’s Day", parties: ["legalEntity"] }],
      off: ["legalEntity"],
    });
  });

  it("shows a Holiday on its Observed date", () => {
    expect(calendarDayOf(calendar, parties, "2027-12-26").holidays).toEqual([]);
    expect(calendarDayOf(calendar, parties, "2027-12-28").holidays).toEqual([
      { name: "Boxing Day", parties: ["legalEntity", "account"] },
    ]);
  });

  it("is off for the Parties whose Working week leaves it out", () => {
    expect(calendarDayOf(calendar, parties, "2027-03-19")).toEqual({
      holidays: [],
      off: ["payrollProvider"],
    });
    expect(calendarDayOf(calendar, parties, "2027-03-20").off).toEqual([
      "legalEntity",
      "account",
      "payrollProvider",
    ]);
    expect(calendarDayOf(calendar, parties, "2027-03-22").off).toEqual([]);
  });
});

describe("a month's days", () => {
  it("runs Monday to Sunday, from the week of the 1st to the week of the last", () => {
    const days = monthDays("2027-03-01");
    expect(days[0]).toBe("2027-03-01");
    expect(days.at(-1)).toBe("2027-04-04");
    expect(days).toHaveLength(35);
  });

  it("starts on the Monday before a 1st that isn't one", () => {
    const days = monthDays("2027-02-01");
    expect(days[0]).toBe("2027-02-01");
    expect(monthDays("2026-12-01")[0]).toBe("2026-11-30");
    expect(monthDays("2026-12-01").at(-1)).toBe("2027-01-03");
  });
});

describe("the calendar's span", () => {
  it("runs from today's month to the end of next year, with no Schedules", () => {
    expect(calendarSpan([], "2026-12-11")).toEqual({
      from: "2026-12-01",
      to: "2027-12-01",
    });
  });

  it("starts at the earliest period with a Schedule", () => {
    expect(calendarSpan(["2026-09-16", "2027-01-01"], "2026-12-11")).toEqual({
      from: "2026-09-01",
      to: "2027-12-01",
    });
  });
});

describe("a period's short label", () => {
  it.each([
    ["Mar 2027", "Mar ’27"],
    ["1–15 Mar 2027", "1–15 Mar ’27"],
    ["29 Dec 2025 – 11 Jan 2026", "29 Dec 2025 – 11 Jan ’26"],
  ])("%s reads %s", (label, short) => {
    expect(shortPeriodLabel(label)).toBe(short);
  });
});
