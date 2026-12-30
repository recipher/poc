// @vitest-environment node
import { describe, expect, it } from "vitest";

import { windowOf } from "../arrivals.ts";
import { addDays } from "../days.ts";
import { templateFor } from "./index.ts";

function maternityOf(country: string) {
  const entry = templateFor(country)!.setup.entries.maternity;
  if (entry === "none" || entry.counting.per !== "arrival") {
    throw new Error(`${country} has no Maternity leave per Arrival`);
  }
  return entry.counting;
}

describe("Maternity leave when the baby comes late", () => {
  // Days before the due date on which each law lets the leave start.
  it.each([
    ["BJ", 42],
    ["CD", 42],
    ["CI", 42],
    ["CM", 28],
    ["CR", 31],
    ["DZ", 42],
    ["EG", 78],
    ["ET", 30],
    ["GA", 42],
    ["GI", 83],
    ["GT", 30],
    ["HN", 42],
    ["HT", 42],
    ["IM", 83],
    ["MA", 49],
    ["MW", 56],
    ["MZ", 20],
    ["NA", 28],
    ["NG", 42],
    ["NI", 28],
    ["PA", 42],
    ["PR", 28],
    ["RW", 14],
    ["SD", 28],
    ["SN", 42],
    ["SV", 42],
    ["SZ", 42],
    ["TG", 56],
    ["TN", 31],
    ["TT", 42],
    ["ZW", 45],
  ])(
    "%s: holds leave begun %i days before the due date, for a birth 2 weeks after it",
    (country, days) => {
      const due = "2027-06-01";
      const born = addDays(due, 14);

      expect(
        windowOf(born, maternityOf(country).window).first <=
          addDays(due, -days),
      ).toBe(true);
    },
  );

  it("Nicaragua: twins have 15 weeks, 2 more than one baby", () => {
    const { allowance, allowanceForSeveral } = maternityOf("NI");

    expect([allowance, allowanceForSeveral]).toEqual([13 * 7, 15 * 7]);
  });
});
