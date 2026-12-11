import { isRegionOf } from "@poc/ui/lib/regions";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { renamedRegions, snapshotRegions } from "./snapshot-regions.ts";

describe("a Holiday's Regions in a snapshot", () => {
  it("are none for a whole-Country Holiday", () => {
    expect(snapshotRegions("GB", [])).toEqual([]);
  });

  it("keep a code @poc/ui shares", () => {
    expect(snapshotRegions("GB", ["GB-ENG", "GB-SCT"])).toEqual([
      "GB-ENG",
      "GB-SCT",
    ]);
  });

  it("take @poc/ui's code for one HolidayAPI calls by an older one", () => {
    expect(snapshotRegions("ZA", ["ZA-GT", "ZA-NL"])).toEqual([
      "ZA-GP",
      "ZA-KZN",
    ]);
    expect(snapshotRegions("FR", ["FR-COR"])).toEqual(["FR-20R"]);
  });

  it("leave out the ones that don't map, keeping the rest", () => {
    expect(snapshotRegions("IN", ["IN-DD", "IN-GA"])).toEqual(["IN-GA"]);
  });

  it("are undefined when none of them map, so the Holiday is left out", () => {
    expect(snapshotRegions("SH", ["SH-TA"])).toBeUndefined();
  });
});

it("renames each code to one of @poc/ui's Regions of its own Country", () => {
  for (const [from, to] of Object.entries(renamedRegions)) {
    const country = from.slice(0, 2) as Country;
    expect(to.slice(0, 2)).toBe(country);
    expect(isRegionOf(country, to)).toBe(true);
    expect(isRegionOf(country, from)).toBe(false);
  }
});
