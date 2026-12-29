/**
 * PROTOTYPE, throwaway (#1441): every real template, as the variants read it,
 * beside made-up Policies. `?world=few` is a new production tenant with a
 * few Policies; `?world=all` is a stage whose seed adopted every one.
 */
import { type Country, countryName } from "@poc/ui/lib/countries";
import { regionName, regionNoun } from "@poc/ui/lib/regions";

import { templateToCompare } from "../../lib/country-templates/comparing";
import {
  countryTemplates,
  regionTemplates,
} from "../../lib/country-templates/index";
import { statesWithoutTemplate } from "../../lib/country-templates/states-without-a-template";
import {
  type AdoptableTemplate,
  type CountryTemplate,
  templateCode,
  type TemplateTypeKey,
  templateTypeKeys,
  templateTypes,
} from "../../lib/country-templates/template";
import type { PolicyLayer } from "../../lib/effective-policy";
import { leaveYearText } from "../../lib/leave-year-setting";
import { allowanceText, holidaysText, policyHref } from "../../lib/policies";
import { policyDifferences } from "../../lib/policy-differences";

export interface MadeUpPolicy {
  workers: number;
}

/** One template in a list. */
export interface Row {
  code: string;
  country: Country;
  region: string | null;
  name: string;
  template: CountryTemplate;
  policy: MadeUpPolicy | undefined;
}

export interface Group {
  country: Row;
  regions: Row[];
}

const few: Record<string, number> = {
  GB: 41,
  NL: 12,
  DE: 9,
  FR: 6,
  US: 23,
  "US-CA": 8,
  IE: 3,
};
/** Policies where there's no template, for variant C's list. */
export type World = "few" | "all";

const rowOf = (template: CountryTemplate, world: World): Row => {
  const code = templateCode(template);
  const workers = few[code];
  return {
    code,
    country: template.country,
    region: template.region ?? null,
    name: template.region
      ? regionName(template.region)
      : countryName(template.country),
    template,
    policy:
      workers !== undefined
        ? { workers }
        : world === "all"
          ? { workers: 0 }
          : undefined,
  };
};

const byName = (a: Row, b: Row) => a.name.localeCompare(b.name, "en");

export function groupsIn(world: World): Group[] {
  const regions = regionTemplates.map((one) => rowOf(one, world)).sort(byName);
  return countryTemplates
    .map((one) => rowOf(one, world))
    .sort(byName)
    .map((country) => ({
      country,
      regions: regions.filter((one) => one.country === country.country),
    }));
}

export interface Filters {
  q: string;
  grade: string;
  policy: string;
}

export const isFiltering = ({ q, grade, policy }: Filters) =>
  Boolean(q.trim() || grade || policy);

const matches = (row: Row, { q, grade, policy }: Filters, under?: Row) => {
  const typed = q.trim().toLowerCase();
  const names = [row.name, under?.name ?? ""].join(" ").toLowerCase();
  return (
    names.includes(typed) &&
    (!grade || row.template.grade === grade) &&
    (!policy || (policy === "yes") === (row.policy !== undefined))
  );
};

/**
 * `groups` with what matches: a Country stays while any Region of it does,
 * `faint` where only they do.
 */
export const filtered = (groups: Group[], filters: Filters) =>
  groups.flatMap((group) => {
    const own = matches(group.country, filters);
    const regions = group.regions.filter((one) =>
      matches(one, filters, group.country),
    );
    return own || regions.length > 0 ? [{ ...group, regions, own }] : [];
  });

/** The Countries researched and given no template, and why. */
export const countriesWithout = [
  {
    name: "Kosovo",
    why: "The platform’s list of Countries leaves it out, so no Worker or Policy can be there.",
  },
  {
    name: "North Korea",
    why: "No statute was found, and there is no ordinary private sector.",
  },
  {
    name: "Vatican City",
    why: "The Holy See is in effect the only employer, and there is no private-sector law.",
  },
];

/** The US states with no template, and what their law says near the six Types. */
export const statesWithout = statesWithoutTemplate.map(({ region, law }) => ({
  code: region,
  name: regionName(region),
  why: law ?? "We found no law of its own that gives more than the Country’s.",
}));

/** A part of a Type's settings, each of its lines. */
export interface Part {
  part: string;
  lines: string[];
}

/** What a template says of one of the six Types. */
export interface TypeSaid {
  key: TemplateTypeKey;
  name: string;
  /** Missing where it sets nothing of the Type. */
  summary: string | undefined;
  parts: Part[];
  about: string | undefined;
}

export interface Read {
  row: Row;
  adoptable: AdoptableTemplate;
  types: TypeSaid[];
  /** The Policy's own settings that it sets. */
  own: { what: string; text: string }[];
  /** For a Region's, its Country's template. */
  above: Read | undefined;
  noun: string;
}

const base: PolicyLayer = {
  id: "default",
  country: null,
  region: null,
  accountId: null,
  leaveYear: { day: 1, month: 1 },
  entries: {},
};

/** Everything the template of `row` says, in words. */
export function read(row: Row, groups: Group[]): Read {
  const { template } = row;
  const compared = templateToCompare(template, []);
  const country = row.region
    ? groups.find((one) => one.country.country === row.country)?.country
    : undefined;
  const above = country && read(country, groups);
  const stack = [
    base,
    ...(country ? [templateToCompare(country.template, []).layer] : []),
    compared.layer,
  ];
  const differences = policyDifferences([base], stack, compared.types);
  const { leaveYear, holidays } = compared.layer;
  return {
    row,
    adoptable: compared.template,
    above,
    noun: regionNoun(row.country),
    own: [
      ...(leaveYear
        ? [{ what: "Leave year starts", text: leaveYearText(leaveYear) }]
        : []),
      ...(holidays
        ? [
            {
              what: "Holidays",
              text: holidaysText(
                holidays,
                (id) => templateTypes[id as TemplateTypeKey]?.name,
              ),
            },
          ]
        : []),
    ],
    types: templateTypeKeys.map((key) => {
      const entry = template.setup.entries[key];
      const found = differences.find(
        (one) => "typeId" in one && one.typeId === key,
      );
      const parts: Part[] = [];
      if (entry !== "none" && found && "parts" in found)
        for (const { part, other } of found.parts) {
          const last = parts.at(-1);
          if (last?.part === part) last.lines.push(other!);
          else parts.push({ part, lines: [other!] });
        }
      return {
        key,
        name: templateTypes[key].name,
        summary: entry === "none" ? undefined : allowanceText(entry),
        parts,
        about: template.about?.[key],
      };
    }),
  };
}

/** What the made-up Default Policy says of a Type, for the grid. */
export const defaultSays: Partial<Record<TemplateTypeKey, string>> = {
  annual: "25 days a year",
  sickness: "Doesn’t count",
};

/** Under Policies: `/policies/templates/US/regions/US-CA`. */
export const templatePath = ({
  country,
  region,
}: Pick<Row, "country" | "region">) =>
  policyHref({ country, region, accountId: null }).replace(
    "/policies/",
    "/policies/templates/",
  );

export const policyPath = ({
  country,
  region,
}: Pick<Row, "country" | "region">) =>
  policyHref({ country, region, accountId: null });
