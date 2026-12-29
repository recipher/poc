/**
 * Makes a Country template ready to compare, with a Policy or with another
 * version of itself. Pure and client-safe, loaded by Vite and by `tsx`.
 */
import type { PolicyLayer } from "../effective-policy.ts";
import { shortDayText } from "../days.ts";
import { families, type Type } from "../policies.ts";
import { adoptable } from "./adopting.ts";
import {
  type AdoptableTemplate,
  type CountryTemplate,
  gradeTexts,
  templateCode,
  templateTypeKeys,
  templateTypes,
} from "./template.ts";

/** A template among the Types there are, as `policyDifferences` compares it. */
export interface ComparedTemplate {
  /** What an Administrator is told of it. */
  template: AdoptableTemplate;
  /** The Policy it would be, to stack under the layers above it. */
  layer: PolicyLayer;
  /**
   * Every Type there is, and those of its six there aren't, in the order
   * they're listed. The same whichever template it is, so any two compare by
   * either's.
   */
  types: Type[];
}

/**
 * `template` ready to compare, its six Types matched by name to `types`,
 * every Type there is. One there isn't has its key for an id, so it's the
 * same Type in every template.
 */
export function templateToCompare(
  template: CountryTemplate,
  types: readonly Type[],
): ComparedTemplate {
  const missing = templateTypeKeys
    .filter(
      (key) =>
        !types.some(
          ({ name }) =>
            name.toLowerCase() === templateTypes[key].name.toLowerCase(),
        ),
    )
    .map((key): Type => ({ id: key, ...templateTypes[key], archived: false }));
  const known = [...types, ...missing].sort(
    (a, b) =>
      families.indexOf(a.family) - families.indexOf(b.family) ||
      a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
  );
  let rules = 0;
  const ready = adoptable(template, known, () => `rule-${(rules += 1)}`);
  const { leaveYear, holidays, timesheet, entries } = ready.setup;
  return {
    template: ready,
    layer: {
      id: `template-${templateCode(template)}-${template.version}`,
      country: template.country,
      region: template.region ?? null,
      accountId: null,
      leaveYear,
      holidays,
      timesheet,
      entries,
    },
    types: known,
  };
}

/** Something a template says beside its settings, with its page's address for a source. */
export interface TemplateWords {
  text: string;
  url?: string;
}

/** What one version of a template says of something that another doesn't. */
export interface WordsDifference {
  what: string;
  added: TemplateWords[];
  dropped: TemplateWords[];
}

/** What `template` says beside its settings, by what it's of, in the order it's shown. */
const wordsOf = (
  template: AdoptableTemplate,
): Record<string, TemplateWords[]> => {
  const texts = (all: readonly string[]) => all.map((text) => ({ text }));
  return {
    "Its law": texts([
      `As of ${shortDayText(template.lawAsOf)}`,
      gradeTexts[template.grade],
    ]),
    "What the Policy can’t hold": texts(template.cannotHold),
    "What to do for each Worker": texts(template.forEachWorker),
    "What to know of its Types": template.about.map(({ type, text }) => ({
      text: `${type}: ${text}`,
    })),
    // Without the date each was checked: checking one again changes nothing.
    Sources: template.sources.map(({ url, what, kind }) => ({
      text: `${what}${kind === "secondary" ? " (not official)" : ""}`,
      url,
    })),
  };
};

/**
 * What `own` says beside its settings that `other`, another version of the
 * same template, doesn't, and the other way round: only what differs.
 */
export function wordsDifferences(
  own: AdoptableTemplate,
  other: AdoptableTemplate,
): WordsDifference[] {
  const [here, there] = [wordsOf(own), wordsOf(other)];
  const without = (some: TemplateWords[], others: TemplateWords[]) =>
    some.filter(
      ({ text, url }) =>
        !others.some((one) => one.text === text && one.url === url),
    );
  return Object.keys(here)
    .map((what) => ({
      what,
      added: without(here[what]!, there[what]!),
      dropped: without(there[what]!, here[what]!),
    }))
    .filter(({ added, dropped }) => added.length + dropped.length > 0);
}
