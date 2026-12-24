import { describe, expect, it } from "vitest";

import { addDays } from "./days.ts";
import {
  countsForText,
  overNowText,
  overWithText,
  rollingLeaveWith,
} from "./rolling-entitlement.ts";
import type { RollingSetting } from "./rolling-setting.ts";

const backward: RollingSetting = {
  unit: "days",
  allowance: 5,
  length: { count: 12, unit: "months" },
  runs: "backward",
  proRate: false,
};
const forward: RollingSetting = { ...backward, runs: "forward" };

/** `count` whole days in a row from `first`, under `setting`. */
const entitlement = (
  setting: RollingSetting,
  first = "2026-06-08",
  count = 0,
) => ({
  rolling: {
    setting,
    days: Array.from({ length: count }, (_, index) => ({
      state: "approved" as const,
      date: addDays(first, index),
      amount: 1,
      minutes: 480,
    })),
    adjustments: [],
    fullTimeWeek: { days: 5, minutes: 2400 },
  },
  patterns: [],
});
const today = "2026-12-24";

describe("which days an Adjustment will count for", () => {
  const says = (setting: RollingSetting, dated: string, count = 0) =>
    countsForText(
      rollingLeaveWith(entitlement(setting, "2026-06-08", count), today),
      setting,
      dated,
    );

  it("is each day whose backward period holds its date", () => {
    expect(says(backward, "2027-03-01")).toBe(
      "It counts for each day from 1 Mar 2027 to 29 Feb 2028.",
    );
  });

  it("is the forward period that holds it, the next to open, or a new one", () => {
    expect(says(forward, "2027-03-01", 1)).toBe(
      "It counts in the 12 months 8 Jun 2026 – 7 Jun 2027.",
    );
    expect(says(forward, "2026-03-01", 1)).toBe(
      "It counts in the 12 months 8 Jun 2026 – 7 Jun 2027, the next to start after its date.",
    );
    expect(says(forward, "2027-08-01", 1)).toBe(
      "It waits for a new 12 months, which the first day taken starts: the one that holds its date, or the next after it.",
    );
  });
});

describe("the days over", () => {
  it("say how to date one that clears them, by the way it runs", () => {
    const now = (setting: RollingSetting, count: number) =>
      overNowText(
        rollingLeaveWith(entitlement(setting, "2026-06-08", count), today),
        setting,
      );

    expect(now(backward, 5)).toBeUndefined();
    expect(now(backward, 6)).toBe(
      "Over now: 13 Jun 2026. To clear it, date it on or before that day.",
    );
    expect(now(backward, 7)).toBe(
      "Over now: 13–14 Jun 2026. To clear them, date it on or before those days.",
    );
    expect(now(forward, 7)).toBe(
      "Over now: 13–14 Jun 2026. To clear them, date it in the 12 months they’re in.",
    );
  });

  it("are given again with one made, any it puts over among them", () => {
    const over = entitlement(backward, "2026-06-08", 7);
    const with_ = (date: string, amount: number, of = over) =>
      overWithText(
        rollingLeaveWith(of, today),
        rollingLeaveWith(of, today, { date, amount }),
      );

    expect(with_("2026-06-13", 2)).toBe("With it, no day is over.");
    expect(with_("2026-06-14", 2)).toBe("Over with it: 13 Jun 2026.");
    const within = entitlement(backward, "2026-06-08", 5);
    expect(with_("2026-06-01", 1, within)).toBeUndefined();
    expect(with_("2026-06-01", -1, within)).toBe("Over with it: 12 Jun 2026.");
  });
});
