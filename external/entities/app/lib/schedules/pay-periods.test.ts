// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  payPeriodContaining,
  payPeriodLabel,
  payPeriodsFromTo,
} from "./pay-periods";

describe("payPeriodContaining", () => {
  it.each([
    ["a month", "monthly", null, "2027-03-17", "2027-03-01", "2027-03-31"],
    ["February", "monthly", null, "2028-02-01", "2028-02-01", "2028-02-29"],
    [
      "the first half",
      "semi-monthly",
      null,
      "2027-03-15",
      "2027-03-01",
      "2027-03-15",
    ],
    [
      "the second half",
      "semi-monthly",
      null,
      "2027-03-16",
      "2027-03-16",
      "2027-03-31",
    ],
    [
      "a short second half",
      "semi-monthly",
      null,
      "2027-02-28",
      "2027-02-16",
      "2027-02-28",
    ],
    [
      "a week from its start",
      "weekly",
      "2026-01-05",
      "2026-01-05",
      "2026-01-05",
      "2026-01-11",
    ],
    [
      "a later week",
      "weekly",
      "2026-01-05",
      "2026-01-21",
      "2026-01-19",
      "2026-01-25",
    ],
    [
      "a week before its start",
      "weekly",
      "2026-01-05",
      "2026-01-04",
      "2025-12-29",
      "2026-01-04",
    ],
    [
      "a fortnight",
      "fortnightly",
      "2026-01-05",
      "2026-01-19",
      "2026-01-19",
      "2026-02-01",
    ],
    [
      "a fortnight before its start",
      "fortnightly",
      "2026-01-05",
      "2025-12-29",
      "2025-12-22",
      "2026-01-04",
    ],
    [
      "four weeks",
      "four-weekly",
      "2026-01-05",
      "2026-03-01",
      "2026-02-02",
      "2026-03-01",
    ],
    [
      "four weeks counted back a year",
      "four-weekly",
      "2026-01-05",
      "2025-01-01",
      "2024-12-09",
      "2025-01-05",
    ],
  ] as const)("finds %s", (_, frequency, periodStart, date, first, last) => {
    expect(payPeriodContaining({ frequency, periodStart }, date)).toEqual({
      first,
      last,
    });
  });
});

describe("payPeriodsFromTo", () => {
  it("lists the months from From's to To's", () => {
    expect(
      payPeriodsFromTo(
        { frequency: "monthly", periodStart: null },
        "2026-11-20",
        "2027-02-01",
      ).map(({ first }) => first),
    ).toEqual(["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01"]);
  });

  it("lists Semi-monthly halves back to back", () => {
    expect(
      payPeriodsFromTo(
        { frequency: "semi-monthly", periodStart: null },
        "2027-02-01",
        "2027-03-01",
      ),
    ).toEqual([
      { first: "2027-02-01", last: "2027-02-15" },
      { first: "2027-02-16", last: "2027-02-28" },
      { first: "2027-03-01", last: "2027-03-15" },
    ]);
  });

  it("counts Fortnightly periods back to back across a year's end", () => {
    expect(
      payPeriodsFromTo(
        { frequency: "fortnightly", periodStart: "2026-01-05" },
        "2025-12-20",
        "2026-01-19",
      ),
    ).toEqual([
      { first: "2025-12-08", last: "2025-12-21" },
      { first: "2025-12-22", last: "2026-01-04" },
      { first: "2026-01-05", last: "2026-01-18" },
      { first: "2026-01-19", last: "2026-02-01" },
    ]);
  });

  it("gives one period when From and To share it", () => {
    expect(
      payPeriodsFromTo(
        { frequency: "weekly", periodStart: "2026-01-05" },
        "2026-01-06",
        "2026-01-08",
      ),
    ).toEqual([{ first: "2026-01-05", last: "2026-01-11" }]);
  });

  it("gives none when To comes before From", () => {
    expect(
      payPeriodsFromTo(
        { frequency: "monthly", periodStart: null },
        "2027-03-01",
        "2027-02-01",
      ),
    ).toEqual([]);
  });
});

describe("payPeriodLabel", () => {
  it.each([
    ["monthly", "2027-03-01", "2027-03-31", "Mar 2027"],
    ["monthly", "2027-09-01", "2027-09-30", "Sep 2027"],
    ["semi-monthly", "2027-03-01", "2027-03-15", "1–15 Mar 2027"],
    ["semi-monthly", "2027-03-16", "2027-03-31", "16–31 Mar 2027"],
    ["weekly", "2026-01-05", "2026-01-11", "5–11 Jan 2026"],
    ["weekly", "2026-01-26", "2026-02-01", "26 Jan – 1 Feb 2026"],
    ["fortnightly", "2026-01-05", "2026-01-18", "5–18 Jan 2026"],
    ["fortnightly", "2025-12-29", "2026-01-11", "29 Dec 2025 – 11 Jan 2026"],
    ["four-weekly", "2026-02-02", "2026-03-01", "2 Feb – 1 Mar 2026"],
  ] as const)(
    "labels a %s period %s as %s",
    (frequency, first, last, label) => {
      expect(payPeriodLabel({ first, last }, frequency)).toBe(label);
    },
  );
});
