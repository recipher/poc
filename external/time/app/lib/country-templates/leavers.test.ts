// @vitest-environment node
import { describe, expect, it } from "vitest";

import { entitlementOf } from "../balances.ts";
import { leaveYearHolding } from "../leave-year.ts";
import { addDays } from "../days.ts";
import { countryTemplates, regionTemplates, templateFor } from "./index.ts";
import {
  type CountryTemplate,
  templateCode,
  type TemplateTypeKey,
  templateTypeKeys,
  templateTypes,
} from "./template.ts";

// Time cuts a year's Allowance to a share at the Leaving date. Where the law
// gives it whole before the year ends, that leaves someone less than they've
// earned, so a template says so, and what Adjustment gives it back.

/**
 * The Countries and Regions where a leaver's share is the law's own, so nothing earned is
 * cut: they earn each year's leave as they work it, though it may be taken
 * sooner. A new template joins one of these or says what's cut.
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

/** Whether Time cuts what `template` gives of a Type upfront, for someone leaving in their sixth year. */
function cutsAtLeaving(
  { country, setup }: CountryTemplate,
  key: TemplateTypeKey,
) {
  const entry = setup.entries[key];
  if (entry === "none" || entry.counting.per !== "leaveYear") return false;
  const { allowance, steps, accrual, unit, wholeFirstYear } = entry.counting;
  // Monthly Accrual only leaves out what they haven't earned.
  if (accrual !== "upfront") return false;
  const startDate = "2027-01-01";
  const { bounds } = leaveYearHolding(
    {
      // A Region's leaves it to its Country's.
      leaveYear: setup.leaveYear ?? templateFor(country)!.setup.leaveYear!,
      startDate,
      closed: [],
    },
    "2032-06-30",
  );
  const daysLeaving = (leavingDate: string | null) =>
    entitlementOf({
      allowance: allowance!,
      ...(steps ? { steps } : {}),
      wholeFirstYear: wholeFirstYear ?? false,
      unit: unit!,
      bounds,
      employment: { startDate, leavingDate },
    }).days;
  return daysLeaving(addDays(bounds.start, 90)) < daysLeaving(null);
}

describe("what a template says of someone who leaves part-way through a year", () => {
  it.each(
    [...countryTemplates, ...regionTemplates].flatMap((template) =>
      templateTypeKeys
        .filter((key) => cutsAtLeaving(template, key))
        .filter((key) => !shareIsTheLaws[key]?.includes(templateCode(template)))
        .map((key) => [
          templateCode(template),
          templateTypes[key].name,
          template,
        ]),
    ) as [string, string, CountryTemplate][],
  )("%s: that %s is cut, and how to give it back", (_, name, template) => {
    expect(template.cannotHold).toContainEqual(
      expect.stringMatching(
        new RegExp(`${name}.* Time (still )?cuts .*leaves`),
      ),
    );
    expect(template.forEachWorker).toContainEqual(
      expect.stringMatching(new RegExp(`^Leaves .*${name}.* Adjustment`)),
    );
  });
});
