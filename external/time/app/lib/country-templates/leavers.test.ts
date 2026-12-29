// @vitest-environment node
import { describe, expect, it } from "vitest";

import { entitlementOf } from "../balances.ts";
import { leaveYearHolding } from "../leave-year.ts";
import { addDays } from "../days.ts";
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
// the year ends, a share is less than they've earned: a Country's template
// gives it whole, and a Region's may say so instead, and what Adjustment gives
// it back.

/**
 * The Countries and Regions where a leaver's share is the law's own, so nothing earned is
 * cut: they earn each year's leave as they work it, though it may be taken
 * sooner. A new template joins one of these or gives the year whole.
 */
const shareIsTheLaws: Partial<Record<TemplateTypeKey, readonly string[]>> = {
  annual: [
    // By the part of the year worked, or its months or weeks. In Argentina,
    // by art. 156, whoever has worked half the year too.
    ...["AR", "AT", "BG", "BN", "CH", "CN", "CZ", "GB", "HR", "HU", "IE", "JO"],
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

/**
 * Whether someone who leaves 90 days into the Leave year that holds `day`, and
 * started on 1 January 2027, has less of `key` than someone who stays.
 */
function cutsAtLeaving(
  { country, setup }: CountryTemplate,
  key: TemplateTypeKey,
  day = "2032-06-30",
) {
  const entry = setup.entries[key];
  if (entry === "none" || entry.counting.per !== "leaveYear") return false;
  const { counting } = entry;
  const { allowance, steps, accrual, unit, wholeFirstYear } = counting;
  // Monthly Accrual only leaves out what they haven't earned.
  if (accrual !== "upfront") return false;
  const startDate = "2027-01-01";
  const leaveYears = {
    leaveYear: setup.leaveYear ?? templateFor(country)!.setup.leaveYear!,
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

/** Each Type `templates` cut for a leaver where a share isn't the law's. */
const cutBeyondTheLaw = (templates: readonly CountryTemplate[]) =>
  templates.flatMap((template) =>
    templateTypeKeys
      .filter((key) => cutsAtLeaving(template, key))
      .filter((key) => !shareIsTheLaws[key]?.includes(templateCode(template)))
      .map((key): [string, string, CountryTemplate] => [
        templateCode(template),
        templateTypes[key].name,
        template,
      ]),
  );

const saysCut = (name: string) =>
  expect.stringMatching(new RegExp(`${name}.* Time (still )?cuts .*leaves`));
const asksToGiveBack = (name: string) =>
  expect.stringMatching(new RegExp(`^Leaves .*${name}.* Adjustment`));

describe("someone who leaves part-way through a Leave year", () => {
  it("has the whole of it by every Country's template, or a share that's the law's", () => {
    expect(
      cutBeyondTheLaw(countryTemplates).map(([code, name]) => [code, name]),
    ).toEqual([]);
  });

  it.each(
    countryTemplates.flatMap((template) =>
      templateTypeKeys
        .filter((key) => {
          const entry = template.setup.entries[key];
          return (
            entry !== "none" &&
            entry.counting.per === "leaveYear" &&
            givesWholeLastYearFrom(entry.counting)
          );
        })
        .map((key): [string, string, CountryTemplate] => [
          template.country,
          templateTypes[key].name,
          template,
        ]),
    ),
  )(
    "isn't said to be cut in %s, whose template gives the year's %s whole",
    (_, name, template) => {
      expect(template.cannotHold).not.toContainEqual(saysCut(name));
      expect(template.forEachWorker).not.toContainEqual(
        expect.stringMatching(
          new RegExp(`^Leaves .*whole.*${name}.*not a share`),
        ),
      );
    },
  );

  // Where the law gives a share at first.
  it.each([
    ["KR", "2027", "2028"],
    ["LK", "2027", "2028"],
    ["PT", "2027", "2028"],
    ["GR", "2028", "2029"],
  ])(
    "has a share of %s's Annual leave in %s, and all of it in %s",
    (code, share, whole) => {
      const template = templateFor(code)!;

      expect(cutsAtLeaving(template, "annual", `${share}-06-30`)).toBe(true);
      expect(cutsAtLeaving(template, "annual", `${whole}-06-30`)).toBe(false);
    },
  );

  it.each(cutBeyondTheLaw(regionTemplates))(
    "is told of in %s's template: that %s is cut, and how to give it back",
    (_, name, template) => {
      expect(template.cannotHold).toContainEqual(saysCut(name));
      expect(template.forEachWorker).toContainEqual(asksToGiveBack(name));
    },
  );
});
