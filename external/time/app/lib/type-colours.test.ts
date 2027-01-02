import { describe, expect, it } from "vitest";

import { categoryColour, type Offered, typeColours } from "./type-colours";

/** `count` Types, oldest first. */
const types = (count: number) =>
  Array.from({ length: count }, (_, index) => `type-${index}`);

/** What a Policy of `country`, or the Default with `null`, offers. */
const offered = (country: string | null, ...typeIds: string[]): Offered[] =>
  typeIds.map((typeId) => ({ country, typeId, hasCard: false }));

describe("the Types' Category colours", () => {
  it("differ for the first six Types, and go round again past them", () => {
    const colours = Object.values(typeColours(types(12), []));
    expect(new Set(colours.slice(0, 6)).size).toBe(6);
    expect(new Set(colours.slice(6)).size).toBe(6);
  });

  it("differ between Types one Country’s Workers are offered, the Default’s among them", () => {
    const colours = typeColours(types(9), [
      ...offered(null, "type-0", "type-1"),
      ...offered("GB", "type-6", "type-7"),
      ...offered("FR", "type-2", "type-8"),
    ]);
    for (const together of [
      ["type-0", "type-1", "type-6", "type-7"],
      ["type-0", "type-1", "type-2", "type-8"],
    ]) {
      expect(new Set(together.map((id) => colours[id])).size).toBe(4);
    }
  });

  it("share one between a Country’s own Types before one every Worker is offered", () => {
    const colours = typeColours(types(7), [
      ...offered(null, "type-0", "type-1", "type-2", "type-3"),
      ...offered("GB", "type-4", "type-5", "type-6"),
    ]);
    expect([colours["type-4"], colours["type-5"]]).toContain(colours["type-6"]);
  });

  it("differ between the Default’s Types and a newer one with a card, however many others come first", () => {
    const colours = typeColours(types(9), [
      ...offered(null, "type-0", "type-1", "type-2", "type-3"),
      ...offered("GB", "type-4", "type-5", "type-6", "type-7"),
      { country: "GB", typeId: "type-8", hasCard: true },
    ]);
    const shown = ["type-0", "type-1", "type-2", "type-3", "type-8"];
    expect(new Set(shown.map((id) => colours[id])).size).toBe(5);
  });

  it("differ between all the Types one Arrival can offer, though they’re too many to differ from every other", () => {
    const perArrival = ["type-6", "type-7", "type-8", "type-9"];
    const colours = typeColours(types(10), [
      ...offered(null, "type-0", "type-1", "type-2", "type-3"),
      ...offered("GB", "type-4", "type-5"),
      ...offered("FR", ...perArrival.slice(0, 2)),
      // Of the Default, and per Arrival here.
      ...["type-2", ...perArrival].map((typeId) => ({
        country: "GB",
        typeId,
        hasCard: false,
        perArrival: true,
      })),
    ]);
    const together = ["type-2", ...perArrival];
    expect(new Set(together.map((id) => colours[id])).size).toBe(5);
  });

  it("stay as they are when a Type is added and offered, in whatever order the Types are read", () => {
    const before = typeColours(types(8), offered("GB", ...types(8)));
    const after = typeColours(
      types(9).reverse(),
      offered("GB", ...types(9)).reverse(),
    );
    expect(after).toMatchObject(before);
  });
});

describe("a Category colour", () => {
  it("is one of six, solid and pale, going round again past the last", () => {
    const six = [0, 1, 2, 3, 4, 5].map(categoryColour);
    expect(new Set(six.map(({ solid }) => solid)).size).toBe(6);
    expect(new Set(six.map(({ pale }) => pale)).size).toBe(6);
    expect(categoryColour(6)).toEqual(six[0]);
  });
});
