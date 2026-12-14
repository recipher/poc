import { regionData } from "../regions/regions.ts";
import type { Country } from "./countries";

/**
 * One of a country's Regions: a top-level ISO 3166-2 subdivision, by its
 * code, uppercase (`GB-SCT`), and its English name ("Scotland").
 */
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

/** The country's Regions, by name: none for a country that has none. */
export function regionsOf(country: Country): readonly Region[] {
  return byCountry.get(country) ?? [];
}

/**
 * Whether `code` is one of the country's Regions, for a Region held as
 * plain text, such as a form's or a Copy's.
 */
export function isRegionOf(country: Country, code: string): boolean {
  return regionsOf(country).some((region) => region.code === code);
}

/** The Region's English name, or its code for one that isn't a Region. */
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

/**
 * What the country calls its Regions, capitalised for a label (“State”):
 * “Region” for one with no word of its own, or no country.
 */
export function regionNoun(country: Country | undefined): string {
  return (country && nouns[country]) ?? "Region";
}
