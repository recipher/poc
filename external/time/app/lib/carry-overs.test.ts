// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  type CarryOver,
  carriedOf,
  carriedUseOf,
  expiryDateOf,
} from "./carry-overs.ts";

// The carry sum (ADR 0073): what carries over of what was left when a
// Leave year ends, by the rule of the Worker's Effective Policy.

const capped = (cap: number, deficitCarries = false) => ({
  cap,
  expiryMonths: 3,
  deficitCarries,
});

describe("The carry sum", () => {
  it("carries what was left, up to the cap", () => {
    expect(carriedOf(3, capped(5))).toBe(3);
    expect(carriedOf(7.5, capped(5))).toBe(5);
    expect(carriedOf(5, capped(5))).toBe(5);
    expect(carriedOf(0.5, capped(0.5))).toBe(0.5);
  });

  it("carries nothing without a cap", () => {
    expect(
      carriedOf(7.5, { cap: null, expiryMonths: null, deficitCarries: false }),
    ).toBe(0);
    expect(
      carriedOf(7.5, { cap: null, expiryMonths: null, deficitCarries: true }),
    ).toBe(0);
  });

  it("carries nothing when nothing was left", () => {
    expect(carriedOf(0, capped(5, true))).toBe(0);
  });

  it("carries a deficit in full, uncapped, where the rule carries one", () => {
    expect(carriedOf(-2, capped(5, true))).toBe(-2);
    expect(carriedOf(-8.5, capped(5, true))).toBe(-8.5);
    expect(
      carriedOf(-3, { cap: null, expiryMonths: null, deficitCarries: true }),
    ).toBe(-3);
  });

  it("writes a deficit off where the rule doesn't carry one", () => {
    expect(carriedOf(-2, capped(5))).toBe(0);
  });
});

describe("The expiry date", () => {
  it("is the anchor plus the expiry's months, less a day", () => {
    expect(expiryDateOf("2027-05-01", 1)).toBe("2027-05-31");
    expect(expiryDateOf("2027-03-01", 1)).toBe("2027-03-31");
    expect(expiryDateOf("2027-01-01", 3)).toBe("2027-03-31");
    expect(expiryDateOf("2027-06-15", 3)).toBe("2027-09-14");
    expect(expiryDateOf("2027-01-01", 2)).toBe("2027-02-28");
    expect(expiryDateOf("2028-01-01", 2)).toBe("2028-02-29");
    expect(expiryDateOf("2027-04-01", 11)).toBe("2028-02-29");
  });

  it("clamps the months to a shorter month's last day before taking the day off", () => {
    expect(expiryDateOf("2027-01-31", 1)).toBe("2027-02-27");
    expect(expiryDateOf("2028-01-31", 1)).toBe("2028-02-28");
    expect(expiryDateOf("2027-03-31", 1)).toBe("2027-04-29");
  });

  it("is none where carried days never expire", () => {
    expect(expiryDateOf("2027-01-01", null)).toBeNull();
  });
});

describe("The Lapse", () => {
  /** 5 days of Annual leave carried out of 2026, for 3 months. */
  const carried = (days = 5, expiryMonths: number | null = 3): CarryOver => ({
    id: "carried",
    typeId: "annual",
    yearFirstDay: "2026-01-01",
    yearLastDay: "2026-12-31",
    anchor: "2027-01-01",
    rule: { cap: 5, expiryMonths, deficitCarries: true },
    allowance: 25,
    leftOver: Math.max(days, 7.5),
    days,
  });
  const day = (
    date: string,
    amount = 1,
    typeId = "annual",
  ): { typeId: string; date: string; amount: number } => ({
    typeId,
    date,
    amount,
  });
  // Two days used before the expiry, one on it, a half after it, one
  // before the anchor and a day of another Type.
  const days = [
    day("2026-12-30"),
    day("2027-01-18"),
    day("2027-02-01", 0.5),
    day("2027-03-31", 0.5),
    day("2027-04-01", 0.5),
    day("2027-02-02", 1, "lieu"),
  ];

  it("is the days carried less the Type's Standing days from the anchor to the expiry date, inclusive", () => {
    expect(carriedUseOf(carried(), days, "2027-02-08")).toMatchObject({
      expiryDate: "2027-03-31",
      used: 2,
      unused: 3,
      expired: false,
    });
  });

  it("counts only once the expiry date has passed", () => {
    expect(carriedUseOf(carried(), days, "2027-03-31")).toMatchObject({
      expired: false,
      lapse: 0,
    });
    expect(carriedUseOf(carried(), days, "2027-04-01")).toMatchObject({
      expired: true,
      used: 2,
      unused: 3,
      lapse: 3,
    });
  });

  it("is never below nothing", () => {
    expect(
      carriedUseOf(
        carried(1.5),
        [...days, day("2027-03-01"), day("2027-03-02")],
        "2027-05-01",
      ),
    ).toMatchObject({ used: 1.5, unused: 0, lapse: 0 });
  });

  it("is none for days that never expire, though Time off uses them", () => {
    expect(carriedUseOf(carried(5, null), days, "2027-12-01")).toEqual({
      expiryDate: null,
      used: 2.5,
      unused: 2.5,
      expired: false,
      lapse: 0,
    });
  });

  it("is none for a deficit, which has no expiry", () => {
    expect(carriedUseOf(carried(-2), days, "2027-05-01")).toEqual({
      expiryDate: null,
      used: 0,
      unused: 0,
      expired: false,
      lapse: 0,
    });
  });
});
