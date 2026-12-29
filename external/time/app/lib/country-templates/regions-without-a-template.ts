/**
 * The Regions looked at and given no template (ADR 0120), so that every one
 * of these Countries' is accounted for: none has a law of its own that gives
 * a private employer's Workers more of the six Types than its Country's
 * template does. Law as of 1 January 2027. One file a Country, in `without/`.
 */
import { countryName, isCountry } from "@poc/ui/lib/countries";
import { regionName } from "@poc/ui/lib/regions";

import type { LayerAddress } from "../effective-policy.ts";
import { atStart, inText, possessive } from "../place-names.ts";
import type { CountryWithoutSome, RegionWithoutTemplate } from "./template.ts";
import { indiaWithout } from "./without/in.ts";
import { pakistanWithout } from "./without/pk.ts";
import { statesWithout } from "./without/us.ts";

/**
 * Each Country whose Regions were looked at, but for Canada: a test holds
 * every one of its to have a template (`canadian-provinces.test.ts`).
 */
export const countriesWithoutSome: readonly CountryWithoutSome[] = [
  // Every one of China's has a template.
  { country: "CN", everyRegion: [], regions: [] },
  indiaWithout,
  pakistanWithout,
  statesWithout,
];

/** Every Region looked at that has no template. */
export const regionsWithoutTemplate: readonly RegionWithoutTemplate[] =
  countriesWithoutSome.flatMap(({ regions }) => regions);

/**
 * Why the Policy at `layer`, which has no template, has none: a Region's by
 * what was found where it was looked at, and that nobody has written one where
 * it wasn't. Nothing for a Country, or an Account, which never has one.
 */
export function whyNoTemplate({
  country,
  region,
  accountId,
}: LayerAddress): string | undefined {
  if (!country || !isCountry(country) || !region || accountId) return undefined;
  const name = regionName(region);
  const its = possessive(countryName(country));
  const found = regionsWithoutTemplate.find((one) => one.region === region);
  return found
    ? `${atStart(inText(name))} has no template: we found no law of its own that gives more than ${its} template does.${found.law ? ` ${found.law}` : ""}`
    : `Nobody has written a template for ${inText(name)}: check what its law adds to ${its}.`;
}
