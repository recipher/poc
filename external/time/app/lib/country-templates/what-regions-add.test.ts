// @vitest-environment node
import { describe, expect, it } from "vitest";

import { chineseProvinces } from "./chinese-provinces.ts";
import { india } from "./countries/in.ts";
import { pakistan } from "./countries/pk.ts";
import { indianStates } from "./indian-states.ts";
import { templateFor } from "./index.ts";
import { pakistaniRegions } from "./pakistani-regions.ts";
import {
  type CountryTemplate,
  type RegionTemplate,
  templateTypeKeys,
} from "./template.ts";

// What India's, China's and Pakistan's Region templates each have to say, and
// that none gives less than its Country's does (ADR 0120).

const byRegion = (templates: readonly RegionTemplate[]) =>
  templates.map((one) => [one.region, one] as const);

/** What a Type gives, by its amount and what it lets build up, in one unit. */
function gives({ setup }: CountryTemplate, key: "annual" | "sickness") {
  const entry = setup.entries[key];
  if (entry === "none" || entry.counting.per !== "leaveYear") return undefined;
  const { unit, allowance, carryOver } = entry.counting;
  const cap = carryOver.tiers[0]!.cap;
  return {
    unit,
    allowance,
    inAll: allowance + (typeof cap === "number" ? cap : 0),
  };
}

/** The most days one Arrival gives by `template`. */
function forABirth({ setup }: CountryTemplate, key: "maternity" | "paternity") {
  const entry = setup.entries[key];
  if (entry === "none" || entry.counting.per !== "arrival") return undefined;
  const { unit, allowance } = entry.counting;
  return allowance! * (unit === "weeks" ? 7 : 1);
}

describe("India's", () => {
  it.each(byRegion(indianStates))(
    "%s says whom its Act covers",
    (_, { cannotHold }) => {
      expect(cannotHold).toContainEqual(
        expect.stringMatching(/^The Act(, .*,)? covers /),
      );
    },
  );

  it.each(byRegion(indianStates))(
    "%s says how to give casual leave, wherever it says there is some",
    (_, { cannotHold, forEachWorker }) => {
      const days = cannotHold
        .join("\n")
        .match(/also gives (\d+) days of casual leave/)?.[1];
      if (!days) return;
      expect(forEachWorker).toContainEqual(
        expect.stringMatching(
          new RegExp(`gives them ${days} days of casual leave.*Add a Type`),
        ),
      );
    },
  );

  it.each(byRegion(indianStates))("%s gives no less", (_, template) => {
    const [theirs, countrys] = [template, india].map((one) =>
      gives(one, "annual"),
    );
    if (!theirs) return;
    expect(theirs.allowance).toBeGreaterThanOrEqual(countrys!.allowance);
    expect(theirs.inAll).toBeGreaterThanOrEqual(countrys!.inAll);
  });
});

describe("China's", () => {
  it.each(byRegion(chineseProvinces))(
    "%s says of each amount which days it counts, as it's set",
    (_, { setup, about }) => {
      for (const key of templateTypeKeys) {
        const entry = setup.entries[key];
        if (entry === "none") continue;
        const { counting } = entry;
        expect(about?.[key], key).toMatch(
          "unit" in counting && counting.unit === "calendarDays"
            ? /calendar days/i
            : /Working days/,
        );
      }
    },
  );

  it.each(byRegion(chineseProvinces))(
    "%s gives more than the national 98 days, and 15 more for two children but for Tibet’s year",
    (region, { setup: { entries } }) => {
      const { maternity } = entries;
      if (maternity === "none" || maternity.counting.per !== "arrival") {
        throw new Error("Maternity leave counts per Arrival");
      }
      const { allowance, allowanceForSeveral } = maternity.counting;
      expect(allowance).toBeGreaterThan(98);
      expect(allowanceForSeveral).toBe(
        region === "CN-XZ" ? null : allowance! + 15,
      );
    },
  );
});

describe("Pakistan's", () => {
  it.each(byRegion(pakistaniRegions))(
    "%s gives no less than the Country's in any Type it sets",
    (_, template) => {
      for (const key of ["annual", "sickness"] as const) {
        const theirs = gives(template, key);
        const countrys = gives(pakistan, key)!;
        if (!theirs) continue;
        expect(theirs.unit).toBe(countrys.unit);
        expect(theirs.allowance).toBeGreaterThanOrEqual(countrys.allowance);
        expect(theirs.inAll).toBeGreaterThanOrEqual(countrys.inAll);
      }
      for (const key of ["maternity", "paternity"] as const) {
        const theirs = forABirth(template, key);
        if (theirs === undefined) continue;
        expect(theirs).toBeGreaterThanOrEqual(forABirth(pakistan, key) ?? 0);
      }
    },
  );

  it("Country's warns of Workers whom no Region Policy reaches", () => {
    expect(pakistan.cannotHold).toContainEqual(
      expect.stringMatching(/with no Region, or in one with no Policy/),
    );
  });

  it("Punjab's says first whether its Labour Code is in force", () => {
    expect(templateFor("PK-PB")!.cannotHold[0]).toMatch(
      /^Whether the Labour Code is in force isn’t confirmed/,
    );
  });
});
