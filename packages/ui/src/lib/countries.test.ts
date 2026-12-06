import { describe, expect, it } from "vitest";

import { isCountry } from "./countries";

describe("isCountry", () => {
  it("accepts an assigned code", () => {
    expect(isCountry("GB")).toBe(true);
  });

  it("refuses an unassigned, reserved or lowercase code", () => {
    expect(isCountry("ZZ")).toBe(false);
    expect(isCountry("EU")).toBe(false);
    expect(isCountry("gb")).toBe(false);
    expect(isCountry("")).toBe(false);
  });
});
