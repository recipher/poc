import { countryName, isCountry } from "@poc/ui/lib/countries";
import { regionName } from "@poc/ui/lib/regions";

import type { LayerAddress } from "../effective-policy.ts";
import { atStart, inText, possessive } from "../place-names.ts";
import type { LookedAtRegions, RegionWithoutTemplate } from "./template.ts";
import { indiaWithout } from "./without/in.ts";
import { pakistanWithout } from "./without/pk.ts";
import { statesWithout } from "./without/us.ts";

/**
 * Each Country whose Regions were looked at, but for Canada: a test holds
 * every one of its to have a template (`canadian-provinces.test.ts`).
 */
export const regionsLookedAt: readonly LookedAtRegions[] = [
  // Every one of China's has a template.
  { country: "CN", everyRegion: [], regions: [] },
  indiaWithout,
  pakistanWithout,
  statesWithout,
];

export const regionsWithoutTemplate: readonly RegionWithoutTemplate[] =
  regionsLookedAt.flatMap(({ regions }) => regions);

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
