import { describe, expect, it } from "vitest";

import type { CarryOver } from "./carry-overs.ts";
import {
  carryOverEntryText,
  carryOverFixesOf,
  carryOverStatusOf,
  policyChangedText,
} from "./carry-overs-explained.ts";
import type { CarryOverRule } from "./policies.ts";

const rule = (
  protectedBy: CarryOverRule["protectedBy"] = [],
  cap: number | null = 5,
): CarryOverRule => ({
  tiers: [{ cap, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy,
});
const sickness = { typeId: "sickness", expiryMonths: 18 };
const maternity = { typeId: "maternity", expiryMonths: null };

describe("What the Carry-overs view says of a rule today's Policy has changed", () => {
  it("says nothing where the rule is the same, protecting Types in any order", () => {
    expect(
      policyChangedText(
        rule([sickness, maternity]),
        rule([maternity, sickness]),
      ),
    ).toBeUndefined();
  });

  it("says the Policy has changed where its cap, expiry or deficit has", () => {
    expect(policyChangedText(rule([sickness]), rule([], null))).toBe(
      "The Policy has changed since",
    );
  });

  it("says what changed where only its Protected days have", () => {
    expect(policyChangedText(rule(), rule([sickness]))).toBe(
      "The Policy now keeps Protected days",
    );
    expect(policyChangedText(rule([sickness]), rule())).toBe(
      "The Policy now keeps no Protected days",
    );
    expect(
      policyChangedText(
        rule([sickness]),
        rule([{ ...sickness, expiryMonths: 24 }]),
      ),
    ).toBe("The Policy’s Protected days have changed since");
  });
});

describe("A Carry-over in hours, in words", () => {
  const inHours: CarryOver = {
    id: "carried",
    typeId: "annual",
    yearFirstDay: "2026-01-01",
    yearLastDay: "2026-12-31",
    anchor: "2027-01-01",
    unit: "hours",
    rule: { ...rule([], 300) },
    allowance: 6000,
    leftOver: 450,
    days: 300,
  };
  const use = {
    expiryDate: "2027-03-31",
    used: 60,
    unused: 240,
    expired: true,
    lapse: 240,
  };

  it("says what was left, carried and lapsed in hours and minutes", () => {
    expect(carryOverStatusOf(inHours, use, "2027-04-01")).toEqual({
      text: "4h lapsed 31 Mar",
      amber: true,
    });
    expect(carryOverEntryText(inHours, use, inHours.rule)).toEqual(
      expect.arrayContaining([
        "7h 30m were left in the Leave year to 31 Dec 2026: 5h carried over, and 2h 30m over the cap lapsed.",
        "Fixed by: Up to 5h carry over, for 3 months; an Allowance of 100h.",
      ]),
    );
  });

  it("says the Allowance before and after where its Steps gave the year another", () => {
    expect(
      carryOverEntryText(inHours, use, inHours.rule, {
        carryOverId: "carried",
        madeAt: "2027-01-01T00:05:00.000Z",
        fixings: [
          {
            at: "2027-02-03T10:00:00.000Z",
            cause: "Start date changed",
            before: { leftOver: 420, unit: "hours" },
            allowance: { before: 5970, after: 6000 },
          },
        ],
      }),
    ).toContain(
      "Fixed again on 3 Feb 2027: Start date changed. The Allowance went from 99h 30m to 100h. Before, 7h were left.",
    );
  });

  it("says the Leave year's dates before and after where a corrected Start date moved it", () => {
    expect(
      carryOverEntryText(inHours, use, inHours.rule, {
        carryOverId: "carried",
        madeAt: "2027-01-01T00:05:00.000Z",
        fixings: [
          {
            at: "2027-02-03T10:00:00.000Z",
            cause: "Start date changed",
            before: { leftOver: 420, unit: "hours" },
            leaveYear: {
              before: { start: "2026-01-15", end: "2027-01-14" },
              after: { start: "2026-01-01", end: "2026-12-31" },
            },
          },
        ],
      }),
    ).toContain(
      "Fixed again on 3 Feb 2027: Start date changed. The Leave year went from 15 Jan 2026 – 14 Jan 2027 to 1 Jan 2026 – 31 Dec 2026. Before, 7h were left.",
    );
  });

  it("offers to give back what lapsed, in minutes", () => {
    expect(carryOverFixesOf(inHours, use)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: "Give back the 4h that lapsed on 31 Mar",
          days: 240,
        }),
      ]),
    );
  });
});
