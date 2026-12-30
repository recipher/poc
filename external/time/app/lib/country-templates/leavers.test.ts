// @vitest-environment node
import { describe, expect, it } from "vitest";

import { entitlementOf } from "../../test/entitlements.ts";
import { leaveYearHolding } from "../leave-year.ts";
import { addDays } from "../days.ts";
import { type PolicyLayer, resolveType } from "../effective-policy.ts";
import { givesWholeLastYearFrom } from "../policies.ts";
import { countryTemplates, regionTemplates, templateFor } from "./index.ts";
import {
  type CountryTemplate,
  templateCode,
  type TemplateTypeKey,
  templateTypeKeys,
  templateTypes,
} from "./template.ts";

// Time cuts a year's Allowance to a share at the Leaving date, unless a Type
// gives leavers the whole last Leave year. Where the law gives it whole before
// the year ends, a share is less than they've earned, so a template gives it
// whole. A Region's is laid over its Country's, whose setting it has where it
// says nothing.

/**
 * The Countries and Regions where a leaver's share is the law's own, so nothing earned is
 * cut: they earn each year's leave as they work it, though it may be taken
 * sooner. A new template joins one of these or gives the year whole.
 */
const shareIsTheLaws: Partial<Record<TemplateTypeKey, readonly string[]>> = {
  annual: [
    // By the part of the year worked, or its months or weeks. In Argentina,
    // by art. 156, whoever has worked half the year too.
    ...[
      "AR",
      "AT",
      "BG",
      "BN",
      "CH",
      "CN",
      "CZ",
      "GB",
      "GH",
      "HR",
      "HU",
      "IE",
      "IM",
      "JO",
    ],
    ...["LI", "ME", "PL", "PS", "RO", "RS", "SG", "SI", "SK", "SY"],
    // By the working year, which the whole of may be taken in after a wait.
    ...["AF", "AM", "AZ", "BY", "EE", "GE", "KG", "KW", "KZ", "LT", "LV"],
    ...["MD", "MN", "OM", "RU", "TJ", "TM", "UA", "UZ"],
    // By the year worked, given here from that year's first day, not after it.
    ...["CA-NB", "CA-QC"],
  ],
  // By the time worked in the year, for whoever hasn't worked all of it.
  sickness: ["MT", "NP"],
};

const layerOf = (template: CountryTemplate): PolicyLayer => ({
  id: templateCode(template),
  country: template.country,
  region: template.region ?? null,
  accountId: null,
  leaveYear: template.setup.leaveYear,
  entries: Object.fromEntries(
    Object.entries(template.setup.entries).flatMap(([key, entry]) =>
      entry === "none" ? [] : [[key, entry]],
    ),
  ),
});

/**
 * How `template` counts `key`, a Region's laid over its Country's: nothing
 * where it leaves the Type out, or doesn't count it per Leave year.
 */
function countingIn(template: CountryTemplate, key: TemplateTypeKey) {
  if (template.setup.entries[key] === "none") return undefined;
  const over = template.region ? [templateFor(template.country)!] : [];
  const counting = resolveType([...over, template].map(layerOf), key)?.settings
    .counting;
  return counting?.per === "leaveYear" ? counting : undefined;
}

/**
 * Whether someone who leaves 90 days into the Leave year that holds `day`, and
 * started on 1 January 2027, has less of `key` than someone who stays.
 */
function cutsAtLeaving(
  template: CountryTemplate,
  key: TemplateTypeKey,
  day = "2032-06-30",
) {
  const counting = countingIn(template, key);
  if (!counting) return false;
  const { allowance, steps, accrual, unit, wholeFirstYear } = counting;
  // Monthly Accrual only leaves out what they haven't earned.
  if (accrual === "monthly") return false;
  const startDate = "2027-01-01";
  const leaveYears = {
    leaveYear:
      template.setup.leaveYear ??
      templateFor(template.country)!.setup.leaveYear!,
    startDate,
    closed: [],
  };
  const { bounds } = leaveYearHolding(leaveYears, day);
  const daysLeaving = (leavingDate: string | null) =>
    entitlementOf({
      allowance: allowance!,
      ...(steps ? { steps } : {}),
      wholeFirstYear: wholeFirstYear ?? false,
      wholeLastYearFrom: givesWholeLastYearFrom(counting),
      leaveYears,
      unit: unit!,
      bounds,
      employment: { startDate, leavingDate },
    }).days;
  return daysLeaving(addDays(bounds.start, 90)) < daysLeaving(null);
}

const templates: readonly CountryTemplate[] = [
  ...countryTemplates,
  ...regionTemplates,
];

/** Each Type of each template that `is` holds of, by its code and name. */
const typesWhere = (
  is: (template: CountryTemplate, key: TemplateTypeKey) => boolean,
) =>
  templates.flatMap((template) =>
    templateTypeKeys
      .filter((key) => is(template, key))
      .map((key): [string, string, CountryTemplate] => [
        templateCode(template),
        templateTypes[key].name,
        template,
      ]),
  );

const isListed = (template: CountryTemplate, key: TemplateTypeKey) =>
  shareIsTheLaws[key]?.includes(templateCode(template)) ?? false;

const givesWhole = (template: CountryTemplate, key: TemplateTypeKey) => {
  const counting = countingIn(template, key);
  return counting !== undefined && !!givesWholeLastYearFrom(counting);
};

const named = (types: [string, string, CountryTemplate][]) =>
  types.map(([code, name]) => `${code} ${name}`);

describe("someone who leaves part-way through a Leave year", () => {
  it("has the whole of it by every template, or a share that's the law's", () => {
    expect(
      named(
        typesWhere(
          (template, key) =>
            cutsAtLeaving(template, key) && !isListed(template, key),
        ),
      ),
    ).toEqual([]);
  });

  it("has only a share where that's the law's, whatever a Region's Country gives", () => {
    expect(
      named(
        typesWhere(
          (template, key) =>
            isListed(template, key) && !cutsAtLeaving(template, key),
        ),
      ),
    ).toEqual([]);
  });

  it.each(typesWhere(givesWhole))(
    "isn't said to be cut in %s, whose template gives the year's %s whole",
    (_, name, template) => {
      expect(template.cannotHold).not.toContainEqual(
        expect.stringMatching(
          new RegExp(`${name}.* Time (still )?cuts .*leaves`),
        ),
      );
      expect(template.forEachWorker).not.toContainEqual(
        expect.stringMatching(
          new RegExp(`^Leaves .*(whole|all).*${name}.*not a share`),
        ),
      );
    },
  );

  // Where the law gives a share at first.
  it.each([
    ["KR", "annual", "2027", "2028"],
    ["LK", "annual", "2027", "2028"],
    ["EG", "annual", "2027", "2028"],
    ["HT", "sickness", "2027", "2028"],
    ["GR", "annual", "2028", "2029"],
    ["PT", "annual", "2028", "2029"],
    ["IN-DL", "sickness", "2027", "2028"],
  ] as const)(
    "has a share of %s's %s in %s, and all of it in %s",
    (code, key, share, whole) => {
      const template = templateFor(code)!;

      expect(cutsAtLeaving(template, key, `${share}-06-30`)).toBe(true);
      expect(cutsAtLeaving(template, key, `${whole}-06-30`)).toBe(false);
    },
  );
});
