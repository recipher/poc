import { regionData } from "../regions/regions.ts";
import type { Country } from "./countries";

export interface Region {
  code: string;
  name: string;
}

const byCountry = new Map<Country, readonly Region[]>(
  Object.entries(regionData).map(([country, regions]) => [
    country as Country,
    regions.map(([code, name]) => ({ code, name })),
  ]),
);

const names = new Map(
  [...byCountry.values()].flat().map(({ code, name }) => [code, name]),
);

export function regionsOf(country: Country): readonly Region[] {
  return byCountry.get(country) ?? [];
}

export function isRegionOf(country: Country, code: string): boolean {
  return regionsOf(country).some((region) => region.code === code);
}

export function regionName(code: string): string {
  return names.get(code) ?? code;
}

/**
 * What a country calls its Regions, where it isn't “Region”: by hand, as
 * CLDR doesn't say, for the countries Records most often hold.
 */
const nouns: Partial<Record<Country, string>> = {
  AR: "Province",
  AT: "State",
  AU: "State or territory",
  BR: "State",
  CA: "Province or territory",
  CH: "Canton",
  CN: "Province",
  DE: "State",
  ES: "Autonomous community",
  GB: "Nation",
  IE: "Province",
  IN: "State or union territory",
  JP: "Prefecture",
  MX: "State",
  NG: "State",
  NL: "Province",
  SE: "County",
  US: "State",
  ZA: "Province",
};

export function regionNoun(country: Country | undefined): string {
  return (country && nouns[country]) ?? "Region";
}
