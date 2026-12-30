// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  carriedOf,
  carriedUseOf,
  type CarryOver,
  expiryDateOf,
  forecastOf,
  forecastsFrom,
  partLabelOf,
  yearEndedOf,
} from "./carry-overs.ts";
import type { CarryOverRule } from "./policies.ts";
import { yearFrom } from "../test/leave-years.ts";

// The carry sum (ADR 0073): what carries over of what was left when a
// Leave year ends, by the rule of the Worker's Effective Policy.

const capped = (cap: number, deficitCarries = false): CarryOverRule => ({
  tiers: [{ cap, expiryMonths: 3 }],
  deficitCarries,
  protectedBy: [],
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
      carriedOf(7.5, {
        tiers: [{ cap: null, expiryMonths: null }],
        deficitCarries: false,
        protectedBy: [],
      }),
    ).toBe(0);
    expect(
      carriedOf(7.5, {
        tiers: [{ cap: null, expiryMonths: null }],
        deficitCarries: true,
        protectedBy: [],
      }),
    ).toBe(0);
  });

  it("carries nothing when nothing was left", () => {
    expect(carriedOf(0, capped(5, true))).toBe(0);
  });

  it("carries a deficit in full, uncapped, where the rule carries one", () => {
    expect(carriedOf(-2, capped(5, true))).toBe(-2);
    expect(carriedOf(-8.5, capped(5, true))).toBe(-8.5);
    expect(
      carriedOf(-3, {
        tiers: [{ cap: null, expiryMonths: null }],
        deficitCarries: true,
        protectedBy: [],
      }),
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

  it("lands whole years on February's last day from a 28 February for want of a 29th, less a day", () => {
    const from = (anchor: string, months: number | null) =>
      expiryDateOf(anchor, months, true);
    expect(from("2027-02-28", 12)).toBe("2028-02-28");
    expect(from("2027-02-28", 24)).toBe("2029-02-27");
    expect(from("2025-02-28", 36)).toBe("2028-02-28");
    expect(from("2027-02-28", 48)).toBe("2031-02-27");
    expect(from("2027-02-28", 18)).toBe("2028-08-27");
    expect(from("2027-02-28", null)).toBeNull();
  });

  it("is none where carried days never expire", () => {
    expect(expiryDateOf("2027-01-01", null)).toBeNull();
  });
});

describe("The Lapse", () => {
  const carried = (days = 5, expiryMonths: number | null = 3): CarryOver => ({
    id: "carried",
    typeId: "annual",
    yearFirstDay: "2026-01-01",
    yearLastDay: "2026-12-31",
    anchor: "2027-01-01",
    rule: {
      tiers: [{ cap: 5, expiryMonths }],
      deficitCarries: true,
      protectedBy: [],
    },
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
    expect(carriedUseOf(carried(), days, "2027-02-08", null)).toMatchObject({
      expiryDate: "2027-03-31",
      used: 2,
      unused: 3,
      expired: false,
    });
  });

  it("counts only once the expiry date has passed", () => {
    expect(carriedUseOf(carried(), days, "2027-03-31", null)).toMatchObject({
      expired: false,
      lapse: 0,
    });
    expect(carriedUseOf(carried(), days, "2027-04-01", null)).toMatchObject({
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
        null,
      ),
    ).toMatchObject({ used: 1.5, unused: 0, lapse: 0 });
  });

  it("is none for days that never expire, though Time off uses them", () => {
    expect(carriedUseOf(carried(5, null), days, "2027-12-01", null)).toEqual({
      expiryDate: null,
      used: 2.5,
      unused: 2.5,
      expired: false,
      lapse: 0,
    });
  });

  it("is none for a deficit, which has no expiry", () => {
    expect(carriedUseOf(carried(-2), days, "2027-05-01", null)).toEqual({
      expiryDate: null,
      used: 0,
      unused: 0,
      expired: false,
      lapse: 0,
    });
  });
});

describe("The forecast", () => {
  const year2026 = yearFrom({ day: 1, month: 1 }, 2026);

  it("is what would carry over of what's left on the year's last day, up to the cap, and what would lapse", () => {
    expect(forecastOf(7.5, capped(5), year2026)).toEqual({
      lastDay: "2026-12-31",
      ended: false,
      left: 7.5,
      carried: 5,
      lapse: 2.5,
      deficitCarries: false,
      expiryDate: "2027-03-31",
    });
  });

  it("lapses nothing when all that's left carries", () => {
    expect(forecastOf(3, capped(5), year2026)).toMatchObject({
      carried: 3,
      lapse: 0,
    });
  });

  it("lapses everything left where the Policy carries nothing, with no expiry", () => {
    expect(
      forecastOf(
        7.5,
        {
          tiers: [{ cap: null, expiryMonths: null }],
          deficitCarries: false,
          protectedBy: [],
        },
        year2026,
      ),
    ).toMatchObject({ carried: 0, lapse: 7.5, expiryDate: null });
  });

  it("carries a deficit, or writes it off, lapsing nothing", () => {
    expect(forecastOf(-2, capped(5, true), year2026)).toMatchObject({
      left: -2,
      carried: -2,
      lapse: 0,
      deficitCarries: true,
      expiryDate: null,
    });
    expect(forecastOf(-2, capped(5), year2026)).toMatchObject({
      carried: 0,
      lapse: 0,
      deficitCarries: false,
    });
  });

  it("has no expiry date where carried days never expire", () => {
    expect(
      forecastOf(
        3,
        {
          tiers: [{ cap: 5, expiryMonths: null }],
          deficitCarries: false,
          protectedBy: [],
        },
        year2026,
      ),
    ).toMatchObject({ carried: 3, expiryDate: null });
  });

  it("follows the Leave year's start", () => {
    expect(
      forecastOf(3, capped(5), yearFrom({ day: 1, month: 4 }, 2026)),
    ).toMatchObject({ lastDay: "2027-03-31", expiryDate: "2027-06-30" });
  });
});

describe("A year's end once it has ended", () => {
  const ended = (leftOver: number, days: number): CarryOver => ({
    id: "carried",
    typeId: "annual",
    yearFirstDay: "2025-01-01",
    yearLastDay: "2025-12-31",
    anchor: "2026-01-01",
    rule: {
      tiers: [{ cap: 5, expiryMonths: 3 }],
      deficitCarries: days < 0,
      protectedBy: [],
    },
    allowance: 25,
    leftOver,
    days,
  });

  it("is what the stored Carry-over carried and what lapsed", () => {
    expect(yearEndedOf(ended(7.5, 5))).toEqual({
      lastDay: "2025-12-31",
      ended: true,
      left: 7.5,
      carried: 5,
      lapse: 2.5,
      deficitCarries: false,
      expiryDate: "2026-03-31",
    });
  });

  it("is a deficit carried or written off", () => {
    expect(yearEndedOf(ended(-2, -2))).toMatchObject({
      left: -2,
      carried: -2,
      lapse: 0,
      deficitCarries: true,
    });
    expect(yearEndedOf(ended(-2, 0))).toMatchObject({
      carried: 0,
      deficitCarries: false,
    });
  });
});

describe("The forecast's months", () => {
  it("are the Leave year's last three, to its last day", () => {
    expect(forecastsFrom(yearFrom({ day: 1, month: 1 }, 2026).bounds)).toBe(
      "2026-10-01",
    );
    expect(forecastsFrom(yearFrom({ day: 1, month: 4 }, 2026).bounds)).toBe(
      "2027-01-01",
    );
    expect(forecastsFrom(yearFrom({ day: 6, month: 4 }, 2026).bounds)).toBe(
      "2027-01-06",
    );
  });
});

describe("What a row of carried days is labelled", () => {
  it("says the Leave year they were left in, by its last day where it isn't a calendar year", () => {
    const july = { yearFirstDay: "2026-07-15", yearLastDay: "2027-07-14" };
    const sickness = { protectorName: "Sickness" };
    expect(partLabelOf(july)).toBe("Carried from the year to 14 Jul 2027");
    expect(partLabelOf(july, sickness)).toBe(
      "Protected by Sickness, from the year to 14 Jul 2027",
    );
    expect(
      partLabelOf(july, {
        ...sickness,
        carriedFrom: "2025-01-01",
        carriedTo: "2025-12-31",
      }),
    ).toBe("Protected by Sickness, from 2025");
  });
});
