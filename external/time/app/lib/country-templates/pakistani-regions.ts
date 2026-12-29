import { balochistan } from "./regions/pk-ba.ts";
import { islamabad } from "./regions/pk-is.ts";
import { punjab } from "./regions/pk-pb.ts";
import { sindh } from "./regions/pk-sd.ts";
import type { RegionTemplate } from "./template.ts";

/**
 * The templates of Pakistan's Regions, each over what its Country's gives them
 * all. One without is in `without/pk.ts`, with why.
 */
export const pakistaniRegions: readonly RegionTemplate[] = [
  balochistan,
  islamabad,
  punjab,
  sindh,
];
