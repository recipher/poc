import { alaska } from "./regions/us-ak.ts";
import { arizona } from "./regions/us-az.ts";
import { california } from "./regions/us-ca.ts";
import { colorado } from "./regions/us-co.ts";
import { connecticut } from "./regions/us-ct.ts";
import { districtOfColumbia } from "./regions/us-dc.ts";
import { delaware } from "./regions/us-de.ts";
import type { CountryTemplate } from "./template.ts";

/** The templates of the US states, and the District of Columbia. */
export const usStates: readonly CountryTemplate[] = [
  alaska,
  arizona,
  california,
  colorado,
  connecticut,
  delaware,
  districtOfColumbia,
];
