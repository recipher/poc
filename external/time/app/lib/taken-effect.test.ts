import { describe, expect, it } from "vitest";

import { takenEffectLines } from "./taken-effect.ts";

const nameOf = (typeId: string) =>
  ({ a: "Annual leave", s: "Study leave" })[typeId];

describe("takenEffectLines", () => {
  it("says whose Balances change which way, by Type, and once that ended Leave years stay", () => {
    expect(
      takenEffectLines(
        [
          { typeId: "a", stops: ["Ada Berg", "Bo Ek"], starts: ["Cy Dahl"] },
          { typeId: "s", stops: [], starts: ["Ada Berg", "Bo Ek"] },
        ],
        nameOf,
      ),
    ).toEqual([
      "Annual leave: the Balances of Ada Berg and Bo Ek change. This Leave year’s Leave stops being usable in it, and can be taken from the next.",
      "Annual leave: the Balance of Cy Dahl changes. This Leave year’s Leave starts being usable in it, not only from the next.",
      "Study leave: the Balances of Ada Berg and Bo Ek change. This Leave year’s Leave starts being usable in it, not only from the next.",
      "Leave years that have ended stay as they are.",
    ]);
  });

  it("names ten of them, then says how many more", () => {
    const stops = Array.from({ length: 12 }, (_, index) => `W${index + 1}`);
    expect(
      takenEffectLines([{ typeId: "a", stops, starts: [] }], nameOf)[0],
    ).toMatch(/of W1, W2, .*W10 and 2 more change\./);
  });

  it("says nothing of nobody", () => {
    expect(takenEffectLines([], nameOf)).toEqual([]);
  });
});
