import { describe, expect, it } from "vitest";

import type { BulkGenerationCycle } from "../../data/bulk-generations.server";
import { bulkGenerationResultsOf } from "./bulk-generation-results";
import type { PeriodOutcome } from "./generations";
import { payPeriodsFromTo, type PayPeriodStructure } from "./pay-periods";
import type { UnmadeReason } from "./schedule";
import { regularCycleOf } from "./schedule-keys";

const monthly: PayPeriodStructure = { frequency: "monthly", periodStart: null };

const holidays = (country: "GB" | "LV" | "EE", year: number): UnmadeReason => ({
  kind: "missing-country-year",
  country,
  year,
});
const gb2027 = holidays("GB", 2027);
const noProvider: UnmadeReason = {
  kind: "missing-party",
  party: "payrollProvider",
};

const skipped = (first: string, ...reasons: UnmadeReason[]): PeriodOutcome => ({
  first,
  kind: "skipped",
  reasons,
});

/** Every Pay period from the one containing `from` to that of `to`, skipped. */
const allSkipped = (
  structure: PayPeriodStructure,
  from: string,
  to: string,
  ...reasons: UnmadeReason[]
) =>
  payPeriodsFromTo(structure, from, to).map(({ first }) =>
    skipped(first, ...reasons),
  );

const generated = (
  outcomes: PeriodOutcome[],
  structure = monthly,
): BulkGenerationCycle => ({
  cycle: regularCycleOf("pay-group"),
  cycleName: null,
  structure,
  payGroupName: "Staff",
  legalEntity: { id: "legal-entity", legalName: "Acme Ltd" },
  from: "2027-01-01",
  to: "2027-12-01",
  outcome: "generated",
  refusal: null,
  generation: { id: "generation", outcomes },
});

const skippedLines = (outcomes: PeriodOutcome[], structure = monthly) =>
  bulkGenerationResultsOf([generated(outcomes, structure)]).problems[0]!
    .skipped;

describe("the Pay periods a Cycle skipped", () => {
  it("gives one line to consecutive ones skipped for the same reasons", () => {
    expect(
      skippedLines(allSkipped(monthly, "2027-01-01", "2027-12-01", gb2027)),
    ).toEqual(["Jan – Dec 2027 · GB 2027"]);
  });

  it("keeps a run of one as it was", () => {
    expect(skippedLines([skipped("2027-03-01", gb2027)])).toEqual([
      "Mar 2027 · GB 2027",
    ]);
  });

  it.each(["drafted", "kept", "unchanged"] as const)(
    "ends a run at one it %s",
    (kind) => {
      expect(
        skippedLines([
          ...allSkipped(monthly, "2027-01-01", "2027-03-01", gb2027),
          { first: "2027-04-01", kind },
          ...allSkipped(monthly, "2027-05-01", "2027-06-01", gb2027),
        ]),
      ).toEqual(["Jan – Mar 2027 · GB 2027", "May – Jun 2027 · GB 2027"]);
    },
  );

  it("gives a run one line even once the Cycle's Pay periods are longer than they were", () => {
    expect(
      skippedLines(allSkipped(monthly, "2027-01-01", "2027-12-01", gb2027), {
        frequency: "quarterly",
        periodStart: "2027-01-01",
      }),
    ).toEqual(["Jan – Dec 2027 · GB 2027"]);
  });

  it("ends a run at one made, even once the Cycle's Pay periods are longer than they were", () => {
    expect(
      skippedLines(
        [
          skipped("2027-01-01", gb2027),
          { first: "2027-02-01", kind: "drafted" },
          skipped("2027-04-01", gb2027),
        ],
        { frequency: "quarterly", periodStart: "2027-01-01" },
      ),
    ).toEqual(["Jan – Mar 2027 · GB 2027", "Apr – Jun 2027 · GB 2027"]);
  });

  it("groups several reasons only with the same set, whatever their order", () => {
    expect(
      skippedLines([
        skipped("2027-01-01", noProvider, gb2027),
        skipped("2027-02-01", gb2027, noProvider),
        skipped("2027-03-01", gb2027),
        skipped("2027-04-01", gb2027, holidays("LV", 2027)),
      ]),
    ).toEqual([
      "Jan – Feb 2027 · No Payroll provider, GB 2027",
      "Mar 2027 · GB 2027",
      "Apr 2027 · GB 2027, LV 2027",
    ]);
  });

  it.each([
    ["monthly", null, "2026-12-01", "2027-02-01", "Dec 2026 – Feb 2027"],
    ["semi-monthly", null, "2027-01-01", "2027-01-16", "1–31 Jan 2027"],
    ["semi-monthly", null, "2027-01-16", "2027-12-31", "16 Jan – 31 Dec 2027"],
    ["weekly", "2026-01-05", "2027-01-04", "2027-01-18", "4–24 Jan 2027"],
    [
      "fortnightly",
      "2026-01-05",
      "2026-12-21",
      "2027-01-04",
      "21 Dec 2026 – 17 Jan 2027",
    ],
    [
      "four-weekly",
      "2026-02-02",
      "2026-02-02",
      "2026-03-02",
      "2 Feb – 29 Mar 2026",
    ],
    ["quarterly", "2027-01-01", "2027-01-01", "2027-06-01", "Jan – Jun 2027"],
    ["quarterly", "2027-01-01", "2027-01-01", "2027-12-01", "Jan – Dec 2027"],
    [
      "half-yearly",
      "2026-07-01",
      "2026-07-01",
      "2027-01-01",
      "Jul 2026 – Jun 2027",
    ],
    [
      "annually",
      "2026-01-01",
      "2026-01-01",
      "2027-01-01",
      "Jan 2026 – Dec 2027",
    ],
  ] as const)(
    "labels a run of %s ones, from %s, of %s to %s, as %s",
    (frequency, periodStart, from, to, label) => {
      const structure = { frequency, periodStart };
      expect(
        skippedLines(allSkipped(structure, from, to, gb2027), structure),
      ).toEqual([`${label} · GB 2027`]);
    },
  );
});

describe("the missing Countries and years", () => {
  it("names each once, in order, with the Cycles it affects", () => {
    const { missingHolidays } = bulkGenerationResultsOf([
      generated(
        allSkipped(
          monthly,
          "2027-01-01",
          "2027-12-01",
          holidays("LV", 2027),
          gb2027,
        ),
      ),
      generated([
        skipped("2027-01-01", noProvider, gb2027),
        { first: "2027-02-01", kind: "drafted" },
        skipped("2027-12-01", holidays("GB", 2028)),
      ]),
    ]);
    expect(missingHolidays).toEqual([
      { countryYear: "GB 2027", cycles: 2 },
      { countryYear: "GB 2028", cycles: 1 },
      { countryYear: "LV 2027", cycles: 1 },
    ]);
  });

  it("are none when Pay periods were skipped for other reasons alone", () => {
    expect(
      bulkGenerationResultsOf([generated([skipped("2027-01-01", noProvider)])])
        .missingHolidays,
    ).toEqual([]);
  });
});

it("counts every skipped Pay period in the totals and the outcome, however they're grouped", () => {
  const { totals, problems } = bulkGenerationResultsOf([
    generated([
      ...allSkipped(monthly, "2027-01-01", "2027-11-01", gb2027),
      { first: "2027-12-01", kind: "drafted" },
    ]),
  ]);
  expect(totals).toEqual({ drafted: 1, kept: 0, unchanged: 0, skipped: 11 });
  expect(problems[0]!.outcome).toBe("1 Draft made, 11 skipped");
});
