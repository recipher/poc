/**
 * Every Country's template, from each batch's own index, by Country. A list
 * rather than `import.meta.glob`, as the seed reads it under `tsx`; a test
 * fails for a file in `countries/` that no batch lists. For the server: a
 * page is sent the one it shows.
 */
import { americasAndPacific } from "./americas-and-pacific.ts";
import { easternEurope } from "./eastern-europe.ts";
import { middleEastAndCentralAsia } from "./middle-east-and-central-asia.ts";
import { southAndEastAsia } from "./south-and-east-asia.ts";
import type { CountryTemplate } from "./template.ts";
import { westernEurope } from "./western-europe.ts";

/** Every Country template there is. */
export const countryTemplates: readonly CountryTemplate[] = [
  ...americasAndPacific,
  ...westernEurope,
  ...easternEurope,
  ...middleEastAndCentralAsia,
  ...southAndEastAsia,
];

/** `country`'s template, if it has one. */
export const templateFor = (country: string): CountryTemplate | undefined =>
  countryTemplates.find((template) => template.country === country);
