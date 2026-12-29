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
  it("is its own among the first 28 Types, more than the seed’s and a template’s six, solid and pale", () => {
    const colours = coloursOf(28);
    expect(new Set(colours.map(({ solid }) => solid)).size).toBe(28);
    expect(new Set(colours.map(({ pale }) => pale)).size).toBe(28);
  });

  it("stays the same as Types are added, going round again past the last", () => {
    expect(coloursOf(29).slice(0, 28)).toEqual(coloursOf(28));
    expect(coloursOf(29).at(-1)).toEqual(coloursOf(1)[0]);
  });
});
