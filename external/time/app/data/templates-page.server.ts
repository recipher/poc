/**
 * What the pages that browse Country and Region templates show (ADR 0120):
 * the table of them all, each row no more than it shows, and one template's
 * own page. They only read.
 */
import { type Country, countryName } from "@poc/ui/lib/countries";
import { regionName, regionNoun } from "@poc/ui/lib/regions";

import { countriesWithoutTemplate } from "../lib/country-templates/countries-without-a-template";
import {
  countryTemplates,
  regionTemplates,
  templateFor,
  templateForLayer,
} from "../lib/country-templates/index";
import {
  readTemplate,
  type TemplateRead,
  type TypeRead,
} from "../lib/country-templates/reading";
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
import { inText } from "../lib/place-names";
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

/** One place's template on its own page, or that it has none. */
export interface TemplatePageData {
  country: Country;
  region: string | null;
  name: string;
  /** Its Country's word for a Region: "State". */
  noun: string;
  template?: TemplateRead;
  /** For a Region's, its Country's name and what its template sets, where it has one. */
  above?: { name: string; types: Pick<TypeRead, "key" | "figure">[] };
  /** Why it has none. */
  noTemplate?: string;
  /** Whether the place has a Policy, one that sets nothing included. */
  hasPolicy: boolean;
  /** The Policies there are, for setting one up, where it has none. */
  listed: ListedPolicy[];
}

/** Why the Country has no template, as far as anybody has looked. */
const whyCountryHasNone = (country: Country) =>
  countriesWithoutTemplate.find(({ code }) => code === country)?.why ??
  `Nobody has written a template for ${inText(countryName(country))}.`;

/** The page of the template for `place`, a Country or one of its Regions. */
export async function templatePageData(
  policies: Pick<PoliciesData, "listPolicies">,
  place: { country: Country; region: string | null },
): Promise<TemplatePageData> {
  const { country, region } = place;
  const layer = { country, region, accountId: null };
  const listed = await policies.listPolicies();
  const hasPolicy = listed.some(isAtLayer(layer));
  const template = templateForLayer(layer);
  const under = region === null ? undefined : templateFor(country);
  return {
    country,
    region,
    name: policyName(layer),
    noun: regionNoun(country),
    hasPolicy,
    listed: hasPolicy || !template ? [] : listed,
    ...(template
      ? { template: readTemplate(template, under) }
      : { noTemplate: whyNoTemplate(layer) ?? whyCountryHasNone(country) }),
    ...(under && {
      above: {
        name: countryName(country),
        types: readTemplate(under).types.map(({ key, figure }) => ({
          key,
          figure,
        })),
      },
    }),
  };
}
