/**
 * Makes a Country template ready to compare, with a Policy or with another
 * version of itself. Pure and client-safe, loaded by Vite and by `tsx`.
 */
import type { PolicyLayer } from "../effective-policy.ts";
import { families, type Type } from "../policies.ts";
import { adoptable } from "./adopting.ts";
import {
  type AdoptableTemplate,
  type CountryTemplate,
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
