// @vitest-environment node
import { describe, expect, it } from "vitest";

import { entitlementOf } from "../balances.ts";
import { leaveYearHolding } from "../leave-year.ts";
import { addDays } from "../days.ts";
import { countryTemplates } from "./index.ts";
import {
  type CountryTemplate,
  type TemplateTypeKey,
  templateTypeKeys,
  templateTypes,
} from "./template.ts";

// Time cuts a year's Allowance to a share at the Leaving date. Where the law
// gives it whole before the year ends, that leaves someone less than they've
// earned, so a Country template says so, and what Adjustment gives it back.

/**
 * The Countries where a leaver's share is the law's own, so nothing earned is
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
  ],
  // By the time worked in the year, for whoever hasn't worked all of it.
  sickness: ["MT", "NP"],
};

/** Whether Time cuts what `template` gives of a Type upfront, for someone leaving in their sixth year. */
function cutsAtLeaving({ setup }: CountryTemplate, key: TemplateTypeKey) {
  const entry = setup.entries[key];
  if (entry === "none" || entry.counting.per !== "leaveYear") return false;
  const { allowance, steps, accrual, unit, wholeFirstYear } = entry.counting;
  // Monthly Accrual only leaves out what they haven't earned.
  if (accrual !== "upfront") return false;
  const startDate = "2027-01-01";
  const { bounds } = leaveYearHolding(
    { leaveYear: setup.leaveYear!, startDate, closed: [] },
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

describe("what a Country template says of someone who leaves part-way through a year", () => {
  it.each(
    countryTemplates.flatMap((template) =>
      templateTypeKeys
        .filter((key) => cutsAtLeaving(template, key))
        .filter(
          (key) => !shareIsTheLaws[key]?.includes(template.country as string),
        )
        .map((key) => [template.country, templateTypes[key].name, template]),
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
