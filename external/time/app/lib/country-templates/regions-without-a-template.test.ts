import { countryName } from "@poc/ui/lib/countries";
import { regionsOf } from "@poc/ui/lib/regions";
import { describe, expect, it } from "vitest";

import { isIsoDate } from "../days.ts";
import { regionTemplates } from "./index.ts";
import { regionsLookedAt } from "./regions-without-a-template.ts";

describe.each(
  regionsLookedAt.map((one) => [countryName(one.country), one] as const),
)("the Regions of %s", (_, { country, everyRegion, regions }) => {
  it("each have a template or are listed without one, never both", () => {
    const accountedFor = [
      ...regionTemplates.filter((one) => one.country === country),
      ...regions,
    ].map(({ region }) => region);

    expect(accountedFor.sort()).toEqual(
      regionsOf(country)
        .map(({ code }) => code)
        .sort(),
    );
  });

  it.each(regions.map((one) => [one.region, one] as const))(
    "%s, without one, has a source of its own, opened on a date",
    (_, { law, sources }) => {
      expect(law).not.toBe("");
      expect(sources.length).toBeGreaterThan(0);
      for (const { url, what, checked } of [...everyRegion, ...sources]) {
        expect(url).toMatch(/^https?:\/\/\S+$/);
        expect(what.trim()).not.toBe("");
        expect(isIsoDate(checked), `${url} has a date checked`).toBe(true);
      }
    },
  );
});
