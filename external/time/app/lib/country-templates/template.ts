import type { Country } from "@poc/ui/lib/countries";

import type { NewType, PolicySetup } from "../../data/policies-data.ts";
import type { Family, TypeSettings } from "../policies.ts";

export const templateTypes = {
  annual: { name: "Annual leave", family: "leave" },
  sickness: { name: "Sickness", family: "absence" },
  maternity: { name: "Maternity leave", family: "leave" },
  paternity: { name: "Paternity leave", family: "leave" },
  bereavement: { name: "Bereavement leave", family: "leave" },
  marriage: { name: "Marriage leave", family: "leave" },
} as const satisfies Record<string, { name: string; family: Family }>;

export type TemplateTypeKey = keyof typeof templateTypes;

export const templateTypeKeys = Object.keys(templateTypes) as TemplateTypeKey[];

export const isTemplateTypeKey = (value: string): value is TemplateTypeKey =>
  Object.hasOwn(templateTypes, value);

export interface TemplateSource {
  url: string;
  what: string;
  kind: "statute" | "official" | "secondary";
  checked: string;
}

export interface CountryTemplate {
  country: Country;
  /** The Region it's for, by its ISO 3166-2 code: missing for a Country's. */
  region?: string;
  /**
   * 1, then one more each time anything in it changes but the date a source
   * was checked, with the one before kept in `earlier/`. A test holds each
   * to what `npm run templates:record` recorded of it.
   */
  version: number;
  lawAsOf: string;
  grade: "fits" | "workaround";
  /**
   * What the Policy sets, as the setup wizard drafts it, but with each Type
   * by its key: in `entries`, and wherever a setting names a Type, such as
   * those protecting days or a Type Holidays float into. `"none"` where the
   * law gives nothing of a Type; one it gives without a figure doesn't count
   * instead. In a Region's, `"none"` leaves the Type to its Country, and any
   * other replaces all its Country says of it. A Requirement's `id` is any
   * name, for notice to be tied to.
   */
  setup: Pick<PolicySetup, "leaveYear" | "holidays" | "timesheet"> & {
    entries: Record<TemplateTypeKey, TypeSettings | "none">;
  };
  about?: Partial<Record<TemplateTypeKey, string>>;
  sources: readonly TemplateSource[];
  /**
   * What the law gives that the Policy can't, each a sentence or two. The
   * first is why the grade is `workaround`, where it is, as the Country
   * report gives it.
   */
  cannotHold: readonly string[];
  forEachWorker: readonly string[];
}

export interface RegionTemplate extends CountryTemplate {
  region: string;
}

export interface RegionWithoutTemplate {
  region: string;
  law: string | null;
  sources: readonly TemplateSource[];
}

export interface LookedAtRegions {
  country: Country;
  everyRegion: readonly TemplateSource[];
  regions: readonly RegionWithoutTemplate[];
}

export const templateCode = ({
  country,
  region,
}: Pick<CountryTemplate, "country" | "region">): string => region ?? country;

export const gradeNames = {
  fits: "Fits",
  workaround: "Workaround",
} as const satisfies Record<CountryTemplate["grade"], string>;

export const notesTitles = {
  about: "What to know of its Types",
  cannotHold: "What the Policy can’t hold",
  elseCannotHold: "What else the Policy can’t hold",
  forEachWorker: "What to do for each Worker",
} as const;

export const gradeTexts = {
  fits: "It holds the law’s main rules for a full-time Worker.",
  workaround:
    "It holds the law’s main rules for a full-time Worker only with a workaround, given below.",
} as const satisfies Record<CountryTemplate["grade"], string>;

export interface AdoptableTemplate extends Pick<
  CountryTemplate,
  | "country"
  | "region"
  | "version"
  | "lawAsOf"
  | "grade"
  | "cannotHold"
  | "forEachWorker"
> {
  sources: TemplateSource[];
  about: { type: string; text: string }[];
  notGiven: string[];
  archived: string[];
  setup: PolicySetup & { newTypes: NewType[] };
}
