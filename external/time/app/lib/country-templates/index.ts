/**
 * Every Country's template, at its newest version, from each batch
 * (`batches.ts`). For the server: a page is sent the one it shows.
 */
import type { Policy } from "../../data/policies-data.ts";
import { templateBatches } from "./batches.ts";
import { earlierTemplates } from "./earlier/index.ts";
import { type CountryTemplate, templateCode } from "./template.ts";

/** Every Country template there is, each at its newest version. */
export const countryTemplates: readonly CountryTemplate[] =
  templateBatches.flatMap(({ templates }) => templates);

/** The newest version of the template with `code`, a Country's, if there is one. */
export const templateFor = (code: string): CountryTemplate | undefined =>
  countryTemplates.find((template) => templateCode(template) === code);

/** The template with `code` as it was at `version`, if there's such a one. */
export const templateAt = (
  code: string,
  version: number,
): CountryTemplate | undefined =>
  [...countryTemplates, ...earlierTemplates].find(
    (template) =>
      templateCode(template) === code && template.version === version,
  );

/**
 * The newest version of the template `policy` was adopted from, and the one
 * it was adopted from or last dealt with, where that's an earlier one.
 */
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
