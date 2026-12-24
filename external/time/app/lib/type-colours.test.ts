import { describe, expect, it } from "vitest";

import { colourIndexes, typeColour } from "./type-colours";

/** The colours of `count` Types, oldest first. */
const coloursOf = (count: number) => {
  const ids = Array.from({ length: count }, (_, index) =>
    String(index).padStart(3, "0"),
  );
  const indexes = colourIndexes(ids);
  return ids.map((id) => typeColour(indexes[id]));
};

describe("a Type's colour", () => {
  it("is its own among the first 20 Types, solid and pale", () => {
    const colours = coloursOf(20);
    expect(new Set(colours.map(({ solid }) => solid)).size).toBe(20);
    expect(new Set(colours.map(({ pale }) => pale)).size).toBe(20);
  });

  it("stays the same as Types are added, going round again past the last", () => {
    expect(coloursOf(21).slice(0, 20)).toEqual(coloursOf(20));
    expect(coloursOf(21).at(-1)).toEqual(coloursOf(1)[0]);
  });
});
