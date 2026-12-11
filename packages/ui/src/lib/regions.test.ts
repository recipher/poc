import { describe, expect, it } from "vitest";

import { countries } from "./countries";
import { isRegionOf, regionName, regionNoun, regionsOf } from "./regions";

describe("regionsOf", () => {
  it("gives a country's top-level subdivisions, by name", () => {
    expect(regionsOf("GB")).toEqual([
      { code: "GB-ENG", name: "England" },
      { code: "GB-NIR", name: "Northern Ireland" },
      { code: "GB-SCT", name: "Scotland" },
      { code: "GB-WLS", name: "Wales" },
    ]);
  });

  it("gives none for a country without any", () => {
    expect(regionsOf("AQ")).toEqual([]);
  });

  it("leaves out territories that are countries of their own", () => {
    const codes = (country: "US" | "CN") =>
      regionsOf(country).map((region) => region.code);

    expect(codes("US")).toContain("US-TX");
    expect(codes("US")).not.toContain("US-PR");
    expect(codes("CN")).not.toContain("CN-TW");
  });

  it("names every Region, without CLDR's markers", () => {
    for (const country of countries) {
      for (const { code, name } of regionsOf(country)) {
        expect(code).toMatch(new RegExp(`^${country}-[A-Z0-9]{1,3}$`));
        expect(name).not.toMatch(/^\s|\s$|[²†]|&amp;/);
        expect(name).not.toBe("");
      }
    }
  });
});

describe("isRegionOf", () => {
  it("accepts one of the country's Regions", () => {
    expect(isRegionOf("GB", "GB-SCT")).toBe(true);
  });

  it("refuses another country's, a lowercase code or none", () => {
    expect(isRegionOf("US", "GB-SCT")).toBe(false);
    expect(isRegionOf("GB", "gb-sct")).toBe(false);
    expect(isRegionOf("GB", "")).toBe(false);
  });
});

describe("regionName", () => {
  it("names a Region in English", () => {
    expect(regionName("DE-BY")).toBe("Bavaria");
  });

  it("gives back a code that isn't a Region", () => {
    expect(regionName("GB-XXX")).toBe("GB-XXX");
  });
});

describe("regionNoun", () => {
  it("gives what a country calls its Regions", () => {
    expect(regionNoun("GB")).toBe("Nation");
    expect(regionNoun("US")).toBe("State");
    expect(regionNoun("CA")).toBe("Province or territory");
  });

  it("gives “Region” for any other country, or none", () => {
    expect(regionNoun("FR")).toBe("Region");
    expect(regionNoun(undefined)).toBe("Region");
  });
});
