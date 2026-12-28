import { describe, expect, it } from "vitest";

import type { Deadline } from "./deadlines.ts";
import type { OccasionAmount } from "./policies.ts";
import {
  caseKeptText,
  casesToChangeTo,
  type FixedOccasionSetting,
  occasionLessThan,
  occasionProRateExample,
} from "./occasions.ts";

/** An Allowance, with no Deadline and any number of Blocks. */
const only = (allowance: number | null): OccasionAmount => ({
  allowance,
  deadline: null,
  mostBlocks: null,
});

describe("where a per-Occasion setting gives less than the layer above", () => {
  it("says both amounts, or that the layer above sets no fixed one", () => {
    expect(occasionLessThan(only(3), only(5), "days")).toEqual([
      "3 days, not 5 days",
    ]);
    expect(occasionLessThan(only(600), only(960), "hours")).toEqual([
      "10h, not 16h",
    ]);
    expect(occasionLessThan(only(2), only(null), "weeks")).toEqual([
      "2 weeks, where it sets no fixed amount",
    ]);
  });

  it("says nothing of as much, more, or no fixed amount", () => {
    for (const allowance of [5, 6, null]) {
      expect(occasionLessThan(only(allowance), only(5), "days")).toEqual([]);
    }
    expect(occasionLessThan(only(null), only(null), "days")).toEqual([]);
  });
});

describe("a Deadline and most Blocks against the layer above's", () => {
  const less = (own: Partial<OccasionAmount>, above: Partial<OccasionAmount>) =>
    occasionLessThan(
      { allowance: 5, deadline: null, mostBlocks: null, ...own },
      { allowance: 5, deadline: null, mostBlocks: null, ...above },
      "days",
    );
  const deadline = (
    by: Deadline["by"],
    count: number,
    unit: Deadline["unit"],
  ) => ({ deadline: { by, count, unit } });

  it("are less where there's a Deadline and it has none, or one that ends sooner", () => {
    expect(less(deadline("start", 4, "weeks"), {})).toEqual([
      "start within 4 weeks, where it has no Deadline",
    ]);
    expect(
      less(deadline("finish", 1, "years"), deadline("finish", 56, "weeks")),
    ).toEqual(["finish within 1 year, not finish within 56 weeks"]);
    // As long, but to finish by, not to start by.
    expect(
      less(deadline("finish", 12, "months"), deadline("start", 1, "years")),
    ).toEqual(["finish within 12 months, not start within 1 year"]);
  });

  it("are no less where it ends as late or later, or there's none", () => {
    expect(less({}, deadline("start", 4, "weeks"))).toEqual([]);
    expect(
      less(deadline("finish", 52, "weeks"), deadline("start", 4, "weeks")),
    ).toEqual([]);
    expect(
      less(deadline("start", 1, "years"), deadline("finish", 12, "months")),
    ).toEqual([]);
  });

  it("are less with fewer Blocks", () => {
    expect(less({ mostBlocks: 1 }, { mostBlocks: 2 })).toEqual([
      "up to 1 Block, not up to 2 Blocks",
    ]);
    expect(less({ mostBlocks: 3 }, {})).toEqual([
      "up to 3 Blocks, not any number of Blocks",
    ]);
    expect(less({ mostBlocks: 3 }, { mostBlocks: 2 })).toEqual([]);
    expect(less({}, { mostBlocks: 2 })).toEqual([]);
  });
});

describe("a per-Occasion pro-rating example", () => {
  const setting = {
    proRate: true,
    fullTimeWeek: { days: 5, minutes: 2250 },
    standardDay: 480,
  };

  it("scales up as well as down, to half days", () => {
    // 4/5 of 3 is 2.4, rounded up to 2.5; 6/5 of 3 is 3.6, up to 4.
    expect(
      occasionProRateExample({ ...setting, unit: "days", allowance: 3 }),
    ).toBe(
      "By their pattern on the Occasion’s date, against the Full-time week (5 days, 37h 30m). Of 3 days, a Worker on 4 days gets 2.5 days, and one on 6 days 4 days. Per Leave year, nobody gets more than the Allowance.",
    );
  });

  it("goes by the hours of a week in hours, and a Working week × Standard day where no Full-time week is set", () => {
    expect(
      occasionProRateExample({
        ...setting,
        fullTimeWeek: null,
        unit: "hours",
        allowance: 24 * 60,
      }),
    ).toBe(
      "By their pattern on the Occasion’s date, against the Full-time week (Working week × 8h). Of 24h, a Worker on 4 days (32h) gets 19h 12m, and one on 6 days (48h) 28h 48m, where the Working week is Monday to Friday. Per Leave year, nobody gets more than the Allowance.",
    );
  });

  it("says everyone gets the whole Allowance where it's off", () => {
    expect(
      occasionProRateExample({
        ...setting,
        proRate: false,
        unit: "days",
        allowance: 3,
      }),
    ).toBe(
      "Every Worker gets the whole Allowance, whatever their Working pattern.",
    );
  });
});

describe("the Cases an Occasion may change to", () => {
  const fixed = (
    caseName: string,
    more: Partial<FixedOccasionSetting> = {},
  ): FixedOccasionSetting => ({
    unit: "calendarDays",
    proRate: false,
    gives: only(15),
    fullTimeWeek: { days: 5, minutes: 2400 },
    caseName,
    ...more,
  });
  const exceptSundays = {
    dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
  } as const;

  it("are the others, where they count the same days", () => {
    const moving = fixed("A move", exceptSundays);
    expect(
      casesToChangeTo(fixed("Marriage", exceptSundays), [
        fixed("Marriage", exceptSundays),
        moving,
      ]),
    ).toEqual({ others: [moving] });
  });

  it("are none, in words, where its Type now counts other days", () => {
    const today = [
      fixed("Marriage", exceptSundays),
      fixed("A move", exceptSundays),
    ];
    expect(casesToChangeTo(fixed("Marriage"), today)).toEqual({
      kept: "unitDiffers",
    });
    expect(
      caseKeptText("unitDiffers", "Family leave", fixed("Marriage"), today),
    ).toBe(
      "What it’s for can’t be changed now: it counts every day, and Family leave now counts every day except Holidays and Sundays. To correct it, cancel its Time off and enter it again for something new.",
    );
  });
});
