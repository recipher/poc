import { describe, expect, it } from "vitest";

import { countingEffectLines, countingMayAffect } from "./counting-change.ts";

const nothing = {
  noMore: 0,
  uncounted: 0,
  rolled: 0,
  adjustments: 0,
  yearlyAdditions: 0,
  keptUnits: [],
};

describe("what a change to how a Type counts does, in words", () => {
  it("says every line that applies, then how to undo it", () => {
    expect(
      countingEffectLines(
        {
          noMore: 8,
          uncounted: 23,
          rolled: 2,
          adjustments: 4,
          yearlyAdditions: 2,
          keptUnits: ["days"],
        },
        "leave",
      ),
    ).toEqual([
      "8 Workers have some left for something already here. They can’t take any more of it.",
      "Leave already entered, for 23 Workers, will count against nothing.",
      "Leave already taken counts at once, and may show some Workers as over.",
      "2 Yearly additions stop counting.",
      "4 Adjustments stop counting.",
      "Anything already here keeps counting in Working days.",
      "Changing it back restores all of this.",
    ]);
  });

  it("counts one as one, and names an Absence Type's as Absence", () => {
    expect(
      countingEffectLines(
        {
          noMore: 1,
          uncounted: 1,
          rolled: 1,
          adjustments: 1,
          yearlyAdditions: 1,
          keptUnits: [],
        },
        "absence",
      ),
    ).toEqual([
      "1 Worker has some left for something already here. They can’t take any more of it.",
      "Absence already entered, for 1 Worker, will count against nothing.",
      "Absence already taken counts at once, and may show some Workers as over.",
      "1 Yearly addition stops counting.",
      "1 Adjustment stops counting.",
      "Changing it back restores all of this.",
    ]);
  });

  it("says nothing where nothing applies", () => {
    expect(countingEffectLines(nothing, "leave")).toEqual([]);
  });
});

describe("whether a change is worth asking about", () => {
  const type = { archived: false };
  it.each([
    ["rolling", "leaveYear", true],
    ["rolling", "none", true],
    ["leaveYear", "rolling", true],
    ["none", "occasion", true],
    ["leaveYear", "none", false],
    ["rolling", "rolling", false],
  ] as const)("from %s to %s: %s", (now, next, asks) => {
    expect(countingMayAffect(type, { per: now }, [{ per: next }])).toBe(asks);
  });
});
