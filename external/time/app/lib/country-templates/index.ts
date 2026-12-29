import type { Policy } from "../../data/policies-data.ts";
import type { LayerAddress } from "../effective-policy.ts";
import { templateBatches } from "./batches.ts";
import { canadianProvinces } from "./canadian-provinces.ts";
import { chineseProvinces } from "./chinese-provinces.ts";
import { earlierTemplates } from "./earlier/index.ts";
import { indianStates } from "./indian-states.ts";
import { pakistaniRegions } from "./pakistani-regions.ts";
import {
  type CountryTemplate,
  type RegionTemplate,
  templateCode,
} from "./template.ts";
import { usStates } from "./us-states.ts";

export const countryTemplates: readonly CountryTemplate[] =
  templateBatches.flatMap(({ templates }) => templates);

/**
 * Every Region template there is. Apart from the Countries', as each is for
 * a Region Policy: adopted as a Country's, it would reach the whole Country.
 */
export const regionTemplates: readonly RegionTemplate[] = [
  ...usStates,
  ...canadianProvinces,
  ...chineseProvinces,
  ...indianStates,
  ...pakistaniRegions,
];

export const templateFor = (code: string): CountryTemplate | undefined =>
  [...countryTemplates, ...regionTemplates].find(
    (template) => templateCode(template) === code,
  );

export const templateForLayer = ({
  country,
  region,
  accountId,
}: LayerAddress): CountryTemplate | undefined =>
  country === null || accountId !== null
    ? undefined
    : templateFor(region ?? country);

export const templateAt = (
  code: string,
  version: number,
): CountryTemplate | undefined =>
  [...countryTemplates, ...regionTemplates, ...earlierTemplates].find(
    (template) =>
      templateCode(template) === code && template.version === version,
  );

export function newerTemplate(
  policy: Pick<Policy, "template" | "templateDealtWith">,
): { newest: CountryTemplate; since: CountryTemplate } | undefined {
  if (!policy.template) return undefined;
  const { code, version } = policy.template;
  const newest = templateFor(code);
  const since = templateAt(
    code,
    Math.max(version, policy.templateDealtWith ?? 0),
  );
  return newest && since && newest.version > since.version
    ? { newest, since }
    : undefined;
}
