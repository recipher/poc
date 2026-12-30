import { describe, expect, it } from "vitest";

import { templateToCompare } from "./country-templates/comparing.ts";
import { countryTemplates, templateFor } from "./country-templates/index.ts";
import type { PolicyLayer } from "./effective-policy.ts";
import {
  type Counting,
  noCarryOver,
  type PerLeaveYear,
  type PolicyEntry,
  type Type,
  type TypeSettings,
} from "./policies.ts";
import {
  policyDifferences,
  type TypeDifference,
} from "./policy-differences.ts";

const type = (name: string, archived = false): Type => ({
  id: name.toLowerCase(),
  name,
  family: "leave",
  archived,
});
const types = [type("Annual"), type("Study")];

const layer = (
  entries: Record<string, PolicyEntry>,
  own: Partial<PolicyLayer> = {},
): PolicyLayer => ({
  id: "one",
  country: "CL",
  region: null,
  accountId: null,
  leaveYear: null,
  entries,
  ...own,
});

const base = layer(
  {},
  { id: "default", country: null, leaveYear: { day: 1, month: 1 } },
);

const yearly = (counting: Partial<PerLeaveYear> = {}): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "days",
    allowance: 20,
    carryOver: noCarryOver,
    ...counting,
  },
});

const between = (own: PolicyLayer, other: PolicyLayer, among = types) =>
  policyDifferences([base, own], [base, other], among);

const parts = (own: TypeSettings, other: TypeSettings) => {
  const [difference, ...more] = between(
    layer({ annual: own }),
    layer({ annual: other }),
  );
  expect(more).toEqual([]);
  expect(difference).toMatchObject({ what: "Annual", kind: "different" });
  return (difference as TypeDifference).parts;
};

describe("how two Policies differ", () => {
  it("says what joiners get in one line, the whole against an amount by the month", () => {
    const byMonth = (amount: number) =>
      yearly({ firstYearByMonth: { amount, most: 20 } });
    const says = (amount: number) =>
      `Joiners get ${amount} days for each full month of the first Leave year, up to 20 days`;
    expect(parts(yearly({ wholeFirstYear: true }), byMonth(2))).toEqual([
      {
        part: "First Leave year",
        kind: "different",
        own: "Joiners get the whole first Leave year",
        other: says(2),
      },
    ]);
    expect(parts(byMonth(3), byMonth(2))).toEqual([
      {
        part: "First Leave year",
        kind: "different",
        own: says(3),
        other: says(2),
      },
    ]);
  });

  it("says each part of a Type that differs, with both sides, and no other", () => {
    expect(
      parts(
        yearly({ allowance: 25, wholeFirstYear: true }),
        yearly({
          scalesUp: true,
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "nothingUntilEnd",
          },
        }),
      ),
    ).toEqual([
      {
        part: "Allowance",
        kind: "different",
        own: "25 days a year",
        other: "20 days a year",
      },
      {
        part: "Above full-time",
        kind: "leftOut",
        other: "More than the Allowance above full-time",
      },
      {
        part: "First Leave year",
        kind: "added",
        own: "Joiners get the whole first Leave year",
      },
      {
        part: "Waiting period",
        kind: "leftOut",
        other: "6 months, nothing earned until it ends",
      },
    ]);
  });

  it("says from which Leave year leavers get the whole last one, and nothing where it's off", () => {
    expect(
      parts(
        yearly({ wholeLastYearFrom: "off" }),
        yearly({ wholeLastYearFrom: "third" }),
      ),
    ).toEqual([
      {
        part: "Last Leave year",
        kind: "leftOut",
        other:
          "Leavers get the whole last Leave year from their third Leave year",
      },
    ]);
    expect(
      between(
        layer({ annual: yearly({ wholeLastYearFrom: "off" }) }),
        layer({ annual: yearly() }),
      ),
    ).toEqual([]);
  });

  it("matches Steps by Length of service, protecting Types and Cases by name", () => {
    expect(
      parts(
        yearly({
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 12, allowance: 21 },
              { months: 24, allowance: 23 },
            ],
          },
          carryOver: {
            ...noCarryOver,
            protectedBy: [{ typeId: "study", expiryMonths: 12 }],
          },
        }),
        yearly({
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 12, allowance: 21 },
              { months: 24, allowance: 22 },
              { months: 36, allowance: 24 },
            ],
          },
        }),
      ),
    ).toEqual([
      {
        part: "Steps",
        kind: "different",
        own: "2 years · 23 days",
        other: "2 years · 22 days",
      },
      { part: "Steps", kind: "leftOut", other: "3 years · 24 days" },
      { part: "Protected days", kind: "added", own: "Study, for 12 months" },
    ]);

    const one = { deadline: null, mostBlocks: null };
    const occasion = (cases: { name: string; allowance: number }[]) => ({
      ...yearly(),
      counting: {
        per: "occasion" as const,
        unit: "days" as const,
        proRate: false,
        gives: { cases: cases.map((given) => ({ ...one, ...given })) },
      },
    });
    expect(
      parts(
        occasion([
          { name: "Child", allowance: 5 },
          { name: "parent", allowance: 3 },
        ]),
        occasion([
          { name: "Parent", allowance: 3 },
          { name: "Child", allowance: 7 },
        ]),
      ),
    ).toEqual([
      {
        part: "Cases",
        kind: "different",
        own: "Child: 5 days",
        other: "Child: 7 days",
      },
    ]);
  });

  it("compares Scheduling rules by what they say, whatever a Requirement's id", () => {
    const rules = (id: string, notice: number) =>
      yearly({
        schedulingRules: [
          { kind: "requirement", id, length: { amount: 2, unit: "weeks" } },
          {
            kind: "notice",
            length: { amount: notice, unit: "months" },
            tiedTo: id,
          },
        ],
      });

    expect(
      between(
        layer({ annual: rules("a", 1) }),
        layer({ annual: rules("b", 1) }),
      ),
    ).toEqual([]);
    expect(parts(rules("a", 1), rules("b", 2))).toEqual([
      {
        part: "Scheduling rules",
        kind: "different",
        own: "1 month’s notice for the 2 weeks in one go",
        other: "2 months’ notice for the 2 weeks in one go",
      },
    ]);
  });

  it("finds a Type counted another way different, saying what each has", () => {
    expect(
      parts(yearly(), {
        ...yearly(),
        counting: {
          per: "rolling",
          unit: "days",
          allowance: 5,
          length: { count: 12, unit: "months" },
          runs: "backward",
          proRate: true,
        },
      }),
    ).toEqual([
      {
        part: "Allowance",
        kind: "different",
        own: "20 days a year",
        other: "5 days in any 12 months",
      },
      { part: "Accrual", kind: "added", own: "Upfront" },
      { part: "Carry-over", kind: "added", own: "Nothing carries over" },
    ]);
  });

  it.each<[string, Counting]>([
    ["doesn't count", { per: "none", unit: "calendarDays" }],
    [
      "counts per Rolling period",
      {
        per: "rolling",
        unit: "calendarDays",
        allowance: 5,
        length: { count: 12, unit: "months" },
        runs: "backward",
        proRate: false,
      },
    ],
    ["counts per Leave year", yearly({ unit: "calendarDays" }).counting],
    [
      "counts per Occasion",
      {
        per: "occasion",
        unit: "calendarDays",
        proRate: false,
        gives: { allowance: 5, deadline: null, mostBlocks: null },
      },
    ],
    [
      "counts per Arrival",
      {
        per: "arrival",
        unit: "calendarDays",
        allowance: 5,
        allowanceForSeveral: null,
        window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
        mostBlocks: null,
      },
    ],
  ])("says which calendar days count where a Type %s", (_, counting) => {
    const counted = { ...yearly(), counting };
    const except = {
      ...counted,
      counting: { ...counting, dayCount: { days: "exceptHolidays" } },
    } as TypeSettings;

    expect(parts(counted, except)).toEqual([
      {
        part: "Counts in",
        kind: "different",
        own: "Calendar days, counting every day",
        other: "Calendar days, counting every day except Holidays",
      },
    ]);
  });

  it("finds a Type only one side offers added or left out, with all it gives", () => {
    const [added, leftOut] = between(
      layer({ annual: yearly(), study: "withdrawn" }),
      layer({ study: yearly({ allowance: 5 }) }),
    );

    expect(added).toMatchObject({
      typeId: "annual",
      kind: "added",
      absent: "Not offered",
    });
    expect(leftOut).toMatchObject({
      typeId: "study",
      kind: "leftOut",
      absent: "Withdrawn",
    });
    expect((leftOut as TypeDifference).parts).toContainEqual({
      part: "Allowance",
      kind: "leftOut",
      other: "5 days a year",
    });
  });

  it("compares what each comes to with the layers above, leaving Archived Types out", () => {
    const above = { ...base, entries: { annual: yearly() } };
    const inherits: PerLeaveYear = {
      per: "leaveYear",
      allowance: 20,
      carryOver: noCarryOver,
    };

    expect(
      policyDifferences(
        [above, layer({})],
        [above, layer({ annual: { ...yearly(), counting: inherits } })],
        types,
      ),
    ).toEqual([]);
    expect(
      between(layer({ old: yearly() }), layer({}), [type("Old", true)]),
    ).toEqual([]);
  });

  it("says the Policy's own settings that differ before any Type", () => {
    expect(
      between(
        layer(
          { annual: yearly() },
          {
            leaveYear: { day: 6, month: 4 },
            holidays: { kind: "floating", typeId: "annual" },
            standardDay: 450,
          },
        ),
        layer({}),
      ),
    ).toMatchObject([
      { what: "Leave year starts", own: "6 April", other: "1 January" },
      { what: "Standard day", own: "7h 30m", other: "8h" },
      { what: "Holidays", own: "Floating into Annual", other: "Fixed" },
      { what: "Annual", kind: "added" },
    ]);
  });
});

describe("a template to compare", () => {
  it.each(countryTemplates.map((template) => [template.country, template]))(
    "%s's differs from itself in nothing",
    (_, template) => {
      const { layer: own, types: among } = templateToCompare(template, []);
      const { layer: other } = templateToCompare(template, []);

      expect(among).toHaveLength(6);
      expect(between(own, other, among)).toEqual([]);
    },
  );

  it("has the Types there are by their ids, and one there isn't left out by its name", () => {
    const chile = templateFor("CL")!;
    const annual = { ...type("ANNUAL leave"), id: "01" };
    const { layer: other, types: among } = templateToCompare(chile, [annual]);

    expect(other.entries).toHaveProperty("01");
    const differences = between(layer({}), other, among);
    expect(differences).toContainEqual(
      expect.objectContaining({ what: "ANNUAL leave", kind: "leftOut" }),
    );
    expect(differences).toContainEqual(
      expect.objectContaining({ what: "Marriage leave", kind: "leftOut" }),
    );
  });
});
