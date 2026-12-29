/**
 * What the pages that browse Country and Region templates show (ADR 0120):
 * the table of them all, each row no more than it shows, and one template's
 * own page. They only read.
 */
import { countryName } from "@poc/ui/lib/countries";
import { regionName } from "@poc/ui/lib/regions";

import { countriesWithoutTemplate } from "../lib/country-templates/countries-without-a-template";
import {
  countryTemplates,
  regionTemplates,
} from "../lib/country-templates/index";
import {
  statesWithoutTemplate,
  whyNoTemplate,
} from "../lib/country-templates/states-without-a-template";
import {
  type CountryTemplate,
  type TemplateTypeKey,
  templateTypeKeys,
} from "../lib/country-templates/template";
import { isAtLayer } from "../lib/effective-policy";
import { allowanceText, policyName, type TypeSettings } from "../lib/policies";
import type {
  PlaceWithoutTemplate,
  TemplateGroup,
  TemplateRow,
} from "../lib/template-table";
import type { ListedPolicy, PoliciesData } from "./policies-data";

/** The table: every template there is, and the places without one. */
export interface TemplatesPageData {
  /** The one date every template gives the law as of. */
  lawAsOf: string;
  groups: TemplateGroup[];
  countriesWithout: PlaceWithoutTemplate[];
  statesWithout: PlaceWithoutTemplate[];
}

/** What a Type gives, short enough for a column: "10+ days", more coming by Step. */
export const figureInBrief = (settings: TypeSettings) =>
  allowanceText(settings)
    .replace(/^Doesn’t count.*/, "Not counted")
    .replace(/^Per Occasion, by Case$/, "By Case")
    .replace(/^No fixed amount, .*/, "No fixed amount")
    .replace(/^(\S+)(.*), then by Step$/, "$1+$2")
    .replace(/ (a year|an Arrival|an Occasion)(?=,|$)/, "")
    .replace(" for two or more children", " for twins");

const placeOf = ({ country, region }: CountryTemplate) => ({
  country,
  region: region ?? null,
  accountId: null,
});

const byName = (one: { name: string }, other: { name: string }) =>
  one.name.localeCompare(other.name, "en");

function rowOf(
  template: CountryTemplate,
  listed: readonly ListedPolicy[],
): TemplateRow {
  const { country, region, accountId } = placeOf(template);
  const layer = { country, region, accountId };
  return {
    country,
    region,
    name: policyName(layer),
    figures: Object.fromEntries(
      templateTypeKeys.map((key) => {
        const entry = template.setup.entries[key];
        return [key, entry === "none" ? null : figureInBrief(entry)];
      }),
    ) as Record<TemplateTypeKey, string | null>,
    grade: template.grade,
    hasPolicy: listed.some(isAtLayer(layer)),
  };
}

/** The table of every template, beside the Policies there are. */
export async function templatesPageData(
  policies: Pick<PoliciesData, "listPolicies">,
): Promise<TemplatesPageData> {
  const listed = await policies.listPolicies();
  const regions = regionTemplates.map((one) => rowOf(one, listed)).sort(byName);
  return {
    lawAsOf: countryTemplates[0]!.lawAsOf,
    groups: countryTemplates
      .map((one) => rowOf(one, listed))
      .sort(byName)
      .map((country) => ({
        country,
        regions: regions.filter((one) => one.country === country.country),
      })),
    countriesWithout: countriesWithoutTemplate.map(({ name, why }) => ({
      name,
      why: `No template. ${why}`,
    })),
    statesWithout: statesWithoutTemplate
      .map(({ region }) => ({
        // Georgia is a Country too.
        name: `${regionName(region)}, ${countryName("US")}`,
        why: whyNoTemplate({ country: "US", region, accountId: null })!,
      }))
      .sort(byName),
  };
}
