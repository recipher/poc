import { describe, expect, it } from "vitest";

import { byCountryName, isCountry, type Country } from "./countries";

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

describe("byCountryName", () => {
  it("orders countries by their names, not their codes", () => {
    const codes: Country[] = ["GB", "DE", "AX", "AL"];

    expect(codes.sort(byCountryName)).toEqual(["AX", "AL", "DE", "GB"]);
  });
});
