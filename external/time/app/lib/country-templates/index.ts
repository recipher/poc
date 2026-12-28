/**
 * Every Country's template, from each batch's own index, by Country. A list
 * rather than `import.meta.glob`, as the seed reads it under `tsx`; a test
 * fails for a file in `countries/` that no batch lists. For the server: a
 * page is sent the one it shows.
 */
import type { LayerAddress } from "../effective-policy.ts";
import { americasAndPacific } from "./americas-and-pacific.ts";
import { canadianProvinces } from "./canadian-provinces.ts";
import { easternEurope } from "./eastern-europe.ts";
import { middleEastAndCentralAsia } from "./middle-east-and-central-asia.ts";
import { southAndEastAsia } from "./south-and-east-asia.ts";
import { type CountryTemplate, templateCode } from "./template.ts";
import { usStates } from "./us-states.ts";
import { westernEurope } from "./western-europe.ts";

/** Every Country template there is. */
export const countryTemplates: readonly CountryTemplate[] = [
  ...americasAndPacific,
  ...westernEurope,
  ...easternEurope,
  ...middleEastAndCentralAsia,
  ...southAndEastAsia,
];

/**
 * Every Region template there is. Apart from the Countries', as each is for
 * a Region Policy: adopted as a Country's, it would reach the whole Country.
 */
export const regionTemplates: readonly CountryTemplate[] = [
  ...usStates,
  ...canadianProvinces,
];

/** The template with `code`, a Country's or a Region's, if there is one. */
export const templateFor = (code: string): CountryTemplate | undefined =>
  [...countryTemplates, ...regionTemplates].find(
    (template) => templateCode(template) === code,
  );

/**
 * The template for the Policy at `layer`: its Country's or its Region's own,
 * and none for the Default or an Account's.
 */
export const templateForLayer = ({
  country,
  region,
  accountId,
}: LayerAddress): CountryTemplate | undefined =>
  country === null || accountId !== null
    ? undefined
    : templateFor(region ?? country);
