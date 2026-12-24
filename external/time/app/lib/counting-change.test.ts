import { describe, expect, it } from "vitest";

import { countingEffectLines } from "./counting-change.ts";

const nothing = { noMore: 0, uncounted: 0, adjustments: 0, keptUnits: [] };

describe("what a change to how a Type counts does, in words", () => {
  it("says every line that applies, then how to undo it", () => {
    expect(
      countingEffectLines(
        { noMore: 8, uncounted: 23, adjustments: 4, keptUnits: ["days"] },
        "leave",
      ),
    ).toEqual([
      "8 Workers have some left for something already here. They can’t take any more of it.",
      "Leave already entered, for 23 Workers, will count against nothing.",
      "4 Adjustments stop counting.",
      "Anything already here keeps counting in Working days.",
      "Changing it back restores all of this.",
    ]);
  });

  it("counts one as one, and names an Absence Type's as Absence", () => {
    expect(
      countingEffectLines(
        { noMore: 1, uncounted: 1, adjustments: 1, keptUnits: [] },
        "absence",
      ),
    ).toEqual([
      "1 Worker has some left for something already here. They can’t take any more of it.",
      "Absence already entered, for 1 Worker, will count against nothing.",
      "1 Adjustment stops counting.",
      "Changing it back restores all of this.",
    ]);
  });

  it("says nothing where nothing applies", () => {
    expect(countingEffectLines(nothing, "leave")).toEqual([]);
  });
});
