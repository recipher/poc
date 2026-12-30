// @vitest-environment node
import { describe, expect, it } from "vitest";

import { forNextYearText } from "./balance-text.ts";
import type { Balance, Entitlement } from "./balances.ts";
import { madeUpText, sumText } from "./entitlement-text.ts";
import { leavesOf } from "./leaves.ts";
import { leavesText } from "./leaves-text.ts";

// How leave earned for the next Leave year is said (ADR 0125).

const earning = {
  days: 20,
  shares: [
    { on: "2027-01-31", amount: 5 },
    { on: "2027-07-31", amount: 15 },
  ],
  yearStart: "2028-01-01",
  usableFrom: "2028-01-01",
  earned: 5,
  early: 0,
};
const entitlement = {
  allowance: 20,
  days: 0,
  forNextYear: earning,
} as Entitlement;

describe("what's earned for the next Leave year, in words", () => {
  it("names the Leave year it's for, what's earned so far and the next share", () => {
    expect(forNextYearText(earning, "days", "2027-03-01")).toBe(
      "Earned for the Leave year from 1 Jan 2028: 5 days so far, of 20 · 15 more on 31 Jul",
    );
  });

  it("says when a Waiting period holds it longer, and what's used early", () => {
    expect(
      forNextYearText(
        { ...earning, earned: 20, early: 5, usableFrom: "2028-04-01" },
        "days",
        "2027-12-31",
      ),
    ).toBe(
      "Earned for the Leave year from 1 Jan 2028: 20 days · usable from 1 Apr 2028, once the Waiting period is over · 5 days of it used early",
    );
  });

  it("says a leaver's is usable on their Leaving date", () => {
    expect(
      forNextYearText(
        { ...earning, usableFrom: "2027-10-31", onLeaving: true },
        "days",
        "2027-08-01",
      ),
    ).toBe(
      "Earned this Leave year: 20 days · usable on the Leaving date, 31 Oct 2027",
    );
  });

  it("is in an Entitlement's sum, so it adds up", () => {
    expect(sumText(entitlement, "days")).toBe("20 −20 for the next Leave year");
  });

  it("is why an Entitlement is nothing", () => {
    expect(madeUpText("Annual leave", entitlement, "days")).toContain(
      "The 20 days this Leave year earns can be taken only from the next, so it counts there, from 1 Jan 2028, and not here.",
    );
  });
});

describe("asking for leave early", () => {
  const bounds = { year: 2027, start: "2027-01-01", end: "2027-12-31" };
  const balance = (leaver: object) =>
    ({
      type: { id: "annual", name: "Annual leave", family: "leave" },
      year: 2027,
      bounds,
      unit: "days",
      entitlement: {
        ...entitlement,
        forNextYear: { ...earning, ...leaver },
      },
      taken: 0,
      booked: 0,
      awaiting: 0,
      left: 0,
      standing: [],
      forNextYear: { ...earning, ...leaver },
    }) as unknown as Balance;
  const asked = ["2027-08-02", "2027-08-03"].map((date) => ({
    date,
    amount: 1,
    minutes: 480,
  }));
  const said = (given: Balance) =>
    leavesText(
      "Annual leave",
      leavesOf([given], "annual", asked as never),
      "yours" as never,
    );

  it("warns once that it's more than can be taken by then", () => {
    expect(said(balance({})).warnings).toEqual([
      "That’s 2 days more Annual leave than can be taken by 3 Aug.",
    ]);
  });

  it("asks a leaver for leave from the Leaving date without a warning", () => {
    const leaver = { usableFrom: "2027-08-02", onLeaving: true };
    expect(said(balance(leaver)).warnings).toEqual([]);
  });
});
