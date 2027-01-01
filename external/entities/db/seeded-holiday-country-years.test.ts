// @vitest-environment node
import { countryYearSnapshotDetail } from "@poc/events";
import { isRegionOf } from "@poc/ui/lib/regions";
import type { Country } from "@poc/ui/lib/countries";
import { describe, expect, it } from "vitest";

import { seededAccounts } from "./seeded-accounts.ts";
import { seededCountryYears } from "./seeded-holiday-country-years.ts";
import { seededLegalEntities } from "./seeded-legal-entities.ts";
import { seededPayrollProviders } from "./seeded-payroll-providers.ts";

/** The Countries of every seeded Party: Legal Entities, Accounts and Payroll providers. */
const partyCountries = [
  ...new Set(
    [...seededLegalEntities, ...seededAccounts, ...seededPayrollProviders].map(
      ({ country }) => country,
    ),
  ),
].sort();

describe("the seeded Copy of Holidays' fixture", () => {
  it("is what Holidays' snapshot Events carry, its Regions @poc/ui's", () => {
    for (const { country, year, holidays } of seededCountryYears) {
      const detail = {
        id: "01KH00000000000000000000H1",
        country,
        year,
        version: 0,
        holidays,
      };

      expect(countryYearSnapshotDetail.parse(detail)).toEqual(detail);
      for (const { regions } of holidays) {
        for (const region of regions) {
          expect(isRegionOf(country as Country, region), region).toBe(true);
        }
      }
    }
  });

  // The seed makes Schedules to the end of next year, and the last periods'
  // dates fall in the year after.
  it.each([1, 2])(
    "covers the year %i ahead for every seeded Party's Country: if not, export it again",
    (ahead) => {
      const wanted = new Date().getUTCFullYear() + ahead;

      const covered = seededCountryYears
        .filter(({ year }) => year === wanted)
        .map(({ country }) => country)
        .sort();

      expect(covered).toEqual(partyCountries);
    },
  );
});
