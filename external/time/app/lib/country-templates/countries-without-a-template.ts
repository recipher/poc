/**
 * The Countries researched and given no template (ADR 0120), with why, as an
 * Administrator is told it. The research gives the same reasons, with what's
 * only for whoever writes templates: `decided.notOffered` in
 * `docs/research/country-leave.json`, which no page reads.
 */

/** A Country without a template. */
export interface CountryWithoutTemplate {
  /** Its ISO 3166-1 code: Kosovo's isn't one the platform lists. */
  code: string;
  name: string;
  why: string;
}

export const countriesWithoutTemplate: readonly CountryWithoutTemplate[] = [
  {
    code: "XK",
    name: "Kosovo",
    why: "The platform’s list of Countries leaves it out, so no Worker or Policy can be there.",
  },
  {
    code: "KP",
    name: "North Korea",
    why: "No statute was found, and there is no ordinary private sector.",
  },
  {
    code: "VA",
    name: "Vatican City",
    why: "The Holy See is in effect the only employer, and there is no private-sector law.",
  },
];
