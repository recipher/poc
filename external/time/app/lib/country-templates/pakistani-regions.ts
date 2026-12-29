import { balochistan } from "./regions/pk-ba.ts";
import { islamabad } from "./regions/pk-is.ts";
import { punjab } from "./regions/pk-pb.ts";
import { sindh } from "./regions/pk-sd.ts";
import type { RegionTemplate } from "./template.ts";

export const pakistaniRegions: readonly RegionTemplate[] = [
  balochistan,
  islamabad,
  punjab,
  sindh,
];
