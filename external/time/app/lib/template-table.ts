/**
 * The table of Country and Region templates: what a row of it shows, which
 * rows a search and its filters keep, and the address that holds them. Pure
 * and client-safe: the rows come from the server (`templates-page.server.ts`),
 * so no page is sent every template.
 */
import type { Country } from "@poc/ui/lib/countries";
import { searchOf } from "@poc/ui/lib/search-string";

import type {
  CountryTemplate,
  TemplateTypeKey,
} from "./country-templates/template.ts";
import { policyHref } from "./policies.ts";

type Grade = CountryTemplate["grade"];

/** One template in the table. */
export interface TemplateRow {
  country: Country;
  /** Its Region's ISO 3166-2 code, or null for a Country's. */
  region: string | null;
  name: string;
  /** Each Type's figure in brief, or null where it sets nothing of it. */
  figures: Record<TemplateTypeKey, string | null>;
  grade: Grade;
  /** Whether the place has a Policy, one that sets nothing included. */
  hasPolicy: boolean;
}

/** A Country's row, with its Regions' under it. */
export interface TemplateGroup {
  country: TemplateRow;
  regions: TemplateRow[];
}

/** A place looked at and given no template, and why. */
export interface PlaceWithoutTemplate {
  name: string;
  why: string;
}

/** The address of the table. */
export const templatesPath = "/policies/templates";

/** The address of a template's page: `/policies/templates/US/regions/US-CA`. */
export const templateHref = ({
  country,
  region = null,
}: {
  country: string;
  region?: string | null;
}) =>
  policyHref({ country, region, accountId: null }).replace(
    "/policies",
    templatesPath,
  );

/** What the table shows, as its address has it. */
export interface TableSearch {
  query: string;
  grade: Grade | undefined;
  /** Only those with a Policy, or only those without. */
  policy: "yes" | "no" | undefined;
  /** The Countries whose Regions are shown. */
  open: string[];
  /** Whether it shows the places without a template. */
  without: boolean;
}

/** One of `options`, or nothing for anything else. */
const oneOf = <T extends string>(value: string | null, options: readonly T[]) =>
  options.find((option) => option === value);

/** What the table shows by a URL's search string. */
export function tableSearchOf(search: string): TableSearch {
  const params = new URLSearchParams(search);
  return {
    query: params.get("q") ?? "",
    grade: oneOf(params.get("grade"), ["fits", "workaround"]),
    policy: oneOf(params.get("policy"), ["yes", "no"]),
    open: params.get("open")?.split(",").filter(Boolean) ?? [],
    without: params.has("without"),
  };
}

/** The search string that shows it, which a template's page keeps for the way back. */
export function tableSearchFor({
  query,
  grade,
  policy,
  open,
  without,
}: TableSearch) {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set("q", q);
  if (grade) params.set("grade", grade);
  if (policy) params.set("policy", policy);
  if (open.length > 0) params.set("open", open.join(","));
  if (without) params.set("without", "");
  return searchOf(params);
}

const named = (name: string, { query }: TableSearch) =>
  name.toLowerCase().includes(query.trim().toLowerCase());

/** Whether anything but its Countries opened narrows the table. */
export const isNarrowed = ({ query, grade, policy }: TableSearch) =>
  Boolean(query.trim() || grade || policy);

/**
 * The groups with what `search` keeps: a Region matches by its Country's name
 * too, and a Country stays while any Region of it matches, `matches` saying
 * whether it does itself.
 */
export function narrowed(
  groups: readonly TemplateGroup[],
  search: TableSearch,
): (TemplateGroup & { matches: boolean })[] {
  const { grade, policy } = search;
  const kept = (row: TemplateRow, name: string) =>
    named(name, search) &&
    (!grade || row.grade === grade) &&
    (!policy || row.hasPolicy === (policy === "yes"));
  return groups.flatMap(({ country, regions }) => {
    const matches = kept(country, country.name);
    const under = regions.filter((one) =>
      kept(one, `${one.name} ${country.name}`),
    );
    return matches || under.length > 0
      ? [{ country, regions: under, matches }]
      : [];
  });
}

/** The places without a template that `search` keeps: none by grade or Policy, as they've neither. */
export const withoutIn = (
  places: readonly PlaceWithoutTemplate[],
  search: TableSearch,
) =>
  search.without && !search.grade && !search.policy
    ? places.filter(({ name }) => named(name, search))
    : [];
