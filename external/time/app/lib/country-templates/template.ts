/**
 * What a Country template is (ADR 0120): the Country Policy we suggest for a
 * Country, from its statutory minimum on a date, in force for nobody until an
 * Administrator adopts it. One file a Country, in `countries/`, each listed
 * in its batch's index. Pure and client-safe, loaded by Vite and by `tsx`.
 */
import type { Country } from "@poc/ui/lib/countries";

import type { NewType, PolicySetup } from "../../data/policies-data.ts";
import type { Family, TypeSettings } from "../policies.ts";

/**
 * The six Types a template speaks for, by the key its settings name them
 * with. Adopting one uses the Type of that name, whatever its capitals, or
 * adds it.
 */
export const templateTypes = {
  annual: { name: "Annual leave", family: "leave" },
  sickness: { name: "Sickness", family: "absence" },
  maternity: { name: "Maternity leave", family: "leave" },
  paternity: { name: "Paternity leave", family: "leave" },
  bereavement: { name: "Bereavement leave", family: "leave" },
  marriage: { name: "Marriage leave", family: "leave" },
} as const satisfies Record<string, { name: string; family: Family }>;

/** One of the six Types, as a template names it. */
export type TemplateTypeKey = keyof typeof templateTypes;

/** Every `TemplateTypeKey`, in the order they're shown. */
export const templateTypeKeys = Object.keys(templateTypes) as TemplateTypeKey[];

/** Whether `value` is a `TemplateTypeKey`. */
export const isTemplateTypeKey = (value: string): value is TemplateTypeKey =>
  Object.hasOwn(templateTypes, value);

/** A page or law that was opened and read for a template. */
export interface TemplateSource {
  url: string;
  /** What it is, and what it was read for. */
  what: string;
  /** The law itself, the state's own guidance, or somebody else's. */
  kind: "statute" | "official" | "secondary";
  /** The ISO date somebody last opened it and checked the template by it. */
  checked: string;
}

/** A Country's template: what's said of one here is so of a Region's too (`RegionTemplate`). */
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
  /** The ISO date it gives the law as of. */
  lawAsOf: string;
  /**
   * How well Time holds the law's core rules for a full-time Worker: as they
   * are, or only with a workaround, which `cannotHold` or `forEachWorker`
   * says.
   */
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
  /** What to know of a Type as it's set here, such as whom else it's for. */
  about?: Partial<Record<TemplateTypeKey, string>>;
  /** Every page or law it was written from. */
  sources: readonly TemplateSource[];
  /**
   * What the law gives that the Policy can't, each a sentence or two. The
   * first is why the grade is `workaround`, where it is, as the Country
   * report gives it.
   */
  cannotHold: readonly string[];
  /** What to do for each Worker it's true of, so nobody gets less than the law. */
  forEachWorker: readonly string[];
}

/** A Region's template, which sets only what its law adds to its Country's. */
export interface RegionTemplate extends CountryTemplate {
  region: string;
}

/** A Region without a template, and what that rests on. */
export interface RegionWithoutTemplate {
  /** Its ISO 3166-2 code. */
  region: string;
  /** What its law says near the six Types, or `null` for nothing found. */
  law: string | null;
  /** What was opened for this Region, besides what was for every one. */
  sources: readonly TemplateSource[];
}

/** A Country whose every Region was looked at, and those without a template. */
export interface LookedAtRegions {
  country: Country;
  /** What was opened for all of its Regions at once. */
  everyRegion: readonly TemplateSource[];
  regions: readonly RegionWithoutTemplate[];
}

/** The code a template goes by, as a Policy keeps it: its Region's, or its Country's. */
export const templateCode = ({
  country,
  region,
}: Pick<CountryTemplate, "country" | "region">): string => region ?? country;

/** Each grade's name in brief. */
export const gradeNames = {
  fits: "Fits",
  workaround: "Workaround",
} as const satisfies Record<CountryTemplate["grade"], string>;

/** What heads each list of a template's notes, wherever they're shown. */
export const notesTitles = {
  about: "What to know of its Types",
  cannotHold: "What the Policy can’t hold",
  /** Where its first line is given apart, as why it needs a workaround. */
  elseCannotHold: "What else the Policy can’t hold",
  forEachWorker: "What to do for each Worker",
} as const;

/** How well a template holds the law, as an Administrator is told. */
export const gradeTexts = {
  fits: "It holds the law’s main rules for a full-time Worker.",
  workaround:
    "It holds the law’s main rules for a full-time Worker only with a workaround, given below.",
} as const satisfies Record<CountryTemplate["grade"], string>;

/**
 * A template ready to adopt among the Types there are: its settings by
 * Type id, and what an Administrator is told of it first.
 */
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
  /** What to know of a Type, by its name. */
  about: { type: string; text: string }[];
  /** The Types the law gives nothing of, or a Region's adds nothing to, by name. */
  notGiven: string[];
  /** The Types it leaves out because the one of that name is Archived, by its name. */
  archived: string[];
  /** Its settings, with the Types to add and the template it's from. */
  setup: PolicySetup & { newTypes: NewType[] };
}
