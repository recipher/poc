// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  allForAYear,
  balanceOf,
  carriedFrom2027,
  leave,
} from "../test/taken-next-year.ts";
import { balanceRowsOf } from "./balance-rows.ts";
import type { StandingDay } from "./balances.ts";
import {
  carryOverEntryText,
  carryOverStatusOf,
} from "./carry-overs-explained.ts";
import type { CarryOver } from "./carry-overs.ts";
import { madeUpText } from "./entitlement-text.ts";
import { leavesOf } from "./leaves.ts";
import { type CarryOverRule, unlimited } from "./policies.ts";
import { fillCarryOver, type PassingPart } from "./protected-days.ts";
import { employedTo } from "../test/employed-to.ts";

// Days carried that lapse partway through the next Leave year, of a Type
// whose leave can be taken only from it (ADR 0125): kept as Protected days as
// the last Leave year before they lapse ends.

const rule: CarryOverRule = {
  tiers: [{ cap: unlimited, expiryMonths: 13 }],
  deficitCarries: false,
  protectedBy: [],
};
const carried = (useBy: string, unused: number): PassingPart => ({
  protectorTypeId: null,
  protectorName: null,
  carriedFrom: "2027-01-01",
  expiryMonths: 13,
  useBy,
  remindedAt: null,
  unused,
});
const protector = (typeId: string, expiryMonths: number, covered: number) => ({
  typeId,
  name: typeId,
  expiryMonths,
  covered,
  coveredInWeeks: 0,
});

/** What 2028's end makes of 20 it earned and the days carried into it. */
function filled({
  passing = [carried("2029-01-31", 30)],
  protectors = [protector("sick", 24, 10)],
  lapsing = 0,
  left = 20 + passing.reduce((sum, { unused }) => sum + unused, 0),
}: {
  passing?: PassingPart[];
  protectors?: ReturnType<typeof protector>[];
  lapsing?: number;
  left?: number;
}) {
  const result = fillCarryOver({
    left,
    rule,
    anchor: "2029-01-01",
    employed: true,
    passing,
    protectors,
    protects: { lapsing, partwayBefore: "2029-12-31" },
  });
  return {
    left: result.left,
    days: result.days,
    parts: result.parts.map((part) => [
      part.passing ? "passing" : part.protectorTypeId,
      part.useBy,
      part.days,
    ]),
  };
}

describe("Filling a Carry-over with days that lapse partway through the next Leave year", () => {
  it("moves as many as were covered into Protected days, and passes on the rest with their date", () => {
    expect(filled({})).toEqual({
      left: 50,
      days: 20,
      parts: [
        ["passing", "2029-01-31", 20],
        ["sick", "2030-12-31", 10],
      ],
    });
  });

  it("uses the count on those that lapsed with the Leave year first, then the earliest use-by date", () => {
    expect(
      filled({
        lapsing: 4,
        passing: [carried("2029-03-31", 8), carried("2029-01-31", 3)],
      }),
    ).toEqual({
      left: 35,
      days: 20,
      parts: [
        ["passing", "2029-03-31", 5],
        ["passing", "2029-01-31", 0],
        ["sick", "2030-12-31", 10],
      ],
    });
  });

  it("leaves to a later Leave year's end those that lapse on the next one's last day, or later", () => {
    expect(
      filled({
        passing: [carried("2029-12-31", 5), carried("2030-06-30", 5)],
      }).parts,
    ).toEqual([
      ["passing", "2030-06-30", 5],
      ["passing", "2029-12-31", 5],
      ["sick", "2030-12-31", 0],
    ]);
  });

  it("never protects those already Protected", () => {
    expect(
      filled({
        passing: [
          { ...carried("2029-01-31", 5), protectorTypeId: "sick" },
          carried("2029-01-31", 3),
        ],
      }).parts,
    ).toEqual([
      ["passing", "2029-01-31", 0],
      ["passing", "2029-01-31", 5],
      ["sick", "2030-12-31", 3],
    ]);
  });

  it("never brings a use-by date forward: days that last as long as the Protected days would, or longer, stay as they are", () => {
    expect(
      filled({
        passing: [carried("2029-02-28", 4), carried("2029-03-31", 6)],
        protectors: [protector("sick", 3, 20)],
      }).parts,
    ).toEqual([
      ["passing", "2029-03-31", 6],
      ["passing", "2029-02-28", 0],
      ["sick", "2029-03-31", 4],
    ]);
  });

  it("leaves days extended to as long as the Protected days would last, or longer, and what was covered to the others", () => {
    expect(
      filled({
        passing: [
          { ...carried("2029-01-31", 6), extendedTo: "2030-01-31" },
          carried("2029-02-28", 8),
        ],
        protectors: [protector("sick", 12, 5)],
      }).parts,
    ).toEqual([
      ["passing", "2029-02-28", 3],
      ["passing", "2029-01-31", 6],
      ["sick", "2029-12-31", 5],
    ]);
  });

  it("protects days extended to a date sooner than the Protected days', with the protecting Type's own expiry", () => {
    expect(
      filled({
        passing: [{ ...carried("2029-01-31", 30), extendedTo: "2030-01-31" }],
      }).parts,
    ).toEqual([
      ["passing", "2029-01-31", 20],
      ["sick", "2030-12-31", 10],
    ]);
  });

  it("goes by each protecting Type's own expiry, the longest first", () => {
    expect(
      filled({
        protectors: [protector("family", 1, 20), protector("sick", 24, 7)],
      }).parts,
    ).toEqual([
      ["passing", "2029-01-31", 23],
      ["sick", "2030-12-31", 7],
      ["family", "2029-01-31", 0],
    ]);
  });

  it("keeps no more than is left of them", () => {
    expect(filled({ left: 6 })).toEqual({
      left: 6,
      days: 0,
      parts: [
        ["passing", "2029-01-31", 0],
        ["sick", "2030-12-31", 6],
      ],
    });
  });
});

// 2027's 20 days, carried into 2028 to use by 31 January 2029, whose sickness
// keeps them for 24 months more.
const protecting = {
  ...allForAYear,
  tiers: [{ cap: unlimited, expiryMonths: 13 }],
  protectedBy: [{ typeId: "sick", expiryMonths: 24 }],
} satisfies CarryOverRule;
const into2028: CarryOver = { ...carriedFrom2027(20), rule: protecting };
/** 5 days of 2025's that lapse as 2028 ends, beside them. */
const withOlder: CarryOver = {
  ...into2028,
  parts: [
    {
      protectorTypeId: null,
      protectorName: null,
      passing: true,
      carriedFrom: "2025-01-01",
      expiryMonths: 36,
      useBy: "2028-12-31",
      days: 5,
      remindedAt: null,
    },
  ],
};
const sick = (from: string, days: number) =>
  leave(from, days).map((day) => ({ ...day, typeId: "sick" }));
const standsAt = (
  on: string,
  given: Omit<Partial<Parameters<typeof balanceOf>[0]>, "on"> = {},
) =>
  balanceOf({
    on,
    counting: { carryOver: protecting },
    carryOvers: [into2028],
    ...given,
  });

describe("the Leave year before they lapse, while it runs", () => {
  it("is forecast to keep as many as it's expected to carry as Protected days, and to pass on the rest", () => {
    const days = sick("2028-04-03", 8);
    const { yearEnd } = standsAt("2028-11-15", {
      carryOvers: [withOlder],
      days,
    });
    // 5 that lapse with it, and 3 of the 20.
    expect(yearEnd).toMatchObject({
      left: 45,
      protected: 8,
      passing: 17,
      carried: 20,
      lapse: 0,
    });
    const next = standsAt("2028-11-15", {
      carryOvers: [withOlder],
      days,
      in: "2029-07-02",
    });
    expect(next.left).toBe(45);
    expect(next.entitlement.carryOvers).toMatchObject([
      {
        expected: true,
        days: 20,
        parts: [
          { passing: true, useBy: "2029-01-31", days: 17 },
          { protectorTypeId: "sick", useBy: "2030-12-31", days: 8 },
        ],
      },
    ]);
  });

  it("is forecast as its end will fix it where an Adjustment leaves less than was carried in", () => {
    const given = {
      days: sick("2028-04-03", 10),
      adjustments: [
        {
          id: "less",
          typeId: "annual",
          days: -25,
          reason: "Paid out",
          leaveYearStart: "2028-01-01",
          madeAt: "2028-05-01",
          madeBy: { name: "Alice" },
        },
      ],
    };
    // 20 carried in and 20 earned, less 25: of the 15 left, 10 are kept.
    expect(standsAt("2028-11-15", given).yearEnd).toMatchObject({
      left: 15,
      protected: 10,
      passing: 5,
      carried: 0,
      lapse: 0,
    });
    expect(
      standsAt("2028-11-15", { ...given, in: "2029-07-02" }).entitlement
        .carryOvers,
    ).toMatchObject([
      {
        days: 0,
        parts: [
          { passing: true, days: 5 },
          { protectorTypeId: "sick", days: 10 },
        ],
      },
    ]);
  });

  it("protects none for a Type taken as it's earned, nor out of a Leave year cut down", () => {
    const days = sick("2028-04-03", 8);
    const [use] = standsAt("2028-11-15", {
      days,
      counting: { carryOver: protecting, canBeTaken: "asEarned" },
    }).entitlement.uses!;
    expect(use).not.toHaveProperty("protected");
    // From July, the Leave year since 1 January is cut down to end in June.
    const cut = standsAt("2028-05-15", {
      days,
      yearStarts: { day: 1, month: 7 },
    });
    expect(cut.cutFrom).toBeDefined();
    expect(cut.entitlement.uses![0]).not.toHaveProperty("protected");
  });
});

describe("the Leave year before they lapse, once its Carry-over is fixed again", () => {
  it("says those it protected are the ones its Carry-over holds, not those extended to last longer", () => {
    const passing = (carriedFrom: string, useBy: string, days: number) => ({
      protectorTypeId: null,
      protectorName: null,
      passing: true,
      carriedFrom,
      expiryMonths: 13,
      useBy,
      days,
      remindedAt: null,
    });
    // 2027's 20 days to 31 January 2029, and 5 of 2026's to 28 February.
    const into: CarryOver = {
      ...into2028,
      parts: [passing("2026-01-01", "2029-02-28", 5)],
    };
    // 2027's were extended by two years, so the 4 covered went to 2026's.
    const outOf2028: CarryOver = {
      ...into2028,
      id: "out",
      yearFirstDay: "2028-01-01",
      yearLastDay: "2028-12-31",
      anchor: "2029-01-01",
      leftOver: 45,
      parts: [
        {
          ...passing("2027-01-01", "2031-01-31", 20),
          extendedBy: 730,
        },
        passing("2026-01-01", "2029-02-28", 1),
        {
          protectorTypeId: "sick",
          protectorName: "Sickness",
          passing: false,
          expiryMonths: 24,
          useBy: "2030-12-31",
          covered: 4,
          coveredInWeeks: 0,
          days: 4,
          remindedAt: null,
        },
      ],
    };

    const { uses, partUses } = standsAt("2029-01-15", {
      in: "2028-07-03",
      carryOvers: [into, outOf2028],
      days: sick("2028-04-03", 4),
    }).entitlement;

    expect(uses![0]).toMatchObject({ unused: 20 });
    expect(uses![0]).not.toHaveProperty("protected");
    expect(partUses![0]![0]).toMatchObject({ unused: 5, protected: 4 });
  });
});

describe("asking for days in it", () => {
  const asked = (sickDays: number, requested: number) => {
    const standing = sick("2028-02-01", sickDays);
    const request = [
      ...leave("2028-12-01", requested),
      ...leave("2029-01-02", 1),
    ];
    const leaves = (awaiting: boolean) => {
      const balances = ["2028-07-03", "2029-07-02"].map((held) =>
        standsAt("2028-11-15", {
          in: held,
          carryOvers: [withOlder],
          days: awaiting ? [...standing, ...request] : standing,
        }),
      );
      const next = leavesOf(balances, "annual", request, { awaiting })[1]!;
      return { left: next.left, expected: next.expected!.days };
    };
    return { before: leaves(false), after: leaves(true) };
  };

  it("leaves the next Leave year just what it has once they're asked for", () => {
    // 5 to use by 31 December and 20 by 31 January, beside the 20 it earns:
    // the request uses the 5 first, and frees what they'd have used of the
    // days ill for some of the 20.
    for (const { ill, requested, expected } of [
      { ill: 3, requested: 2, expected: 43 },
      { ill: 3, requested: 4, expected: 41 },
      { ill: 8, requested: 4, expected: 41 },
      { ill: 8, requested: 10, expected: 35 },
      { ill: 200, requested: 10, expected: 35 },
    ]) {
      const leaves = { left: expected - 1, expected };
      expect(asked(ill, requested)).toEqual({ before: leaves, after: leaves });
    }
  });
});

describe("the days kept, in words", () => {
  const said = (on: string, days: StandingDay[], leavingDate?: string) => {
    const balance = standsAt(on, { days, in: "2028-07-03", leavingDate });
    const { entitlement } = balance;
    const [carryOver] = entitlement.carryOvers!;
    const [use] = entitlement.uses!;
    return {
      row: balanceRowsOf(balance, on).outlasting[0]!.date,
      madeUp: madeUpText("Annual leave", entitlement, "days").join(" "),
      status: carryOverStatusOf(carryOver!, employedTo(), use, on),
      entry: carryOverEntryText(carryOver!, employedTo(), use, protecting).join(
        " ",
      ),
    };
  };

  it("are said to be Protected from the Leave year's end, not from their use-by date", () => {
    const some = said("2028-12-20", sick("2028-04-03", 5));
    expect(some.row).toBe(
      "use by 31 January 2029 · 5 days will be protected after 31 December 2028",
    );
    expect(some.madeUp).toContain(
      "so 15 days will lapse unless taken by then, and 5 days will be protected after 31 Dec 2028.",
    );
    expect(some.status).toEqual({
      text: "20 unused, use by 31 Jan, 5 days protected after 31 Dec",
      amber: false,
    });
    expect(some.entry).toContain(
      "20 days more to use by 31 Jan 2029, or 15 days will lapse, and 5 days will be protected after 31 Dec 2028.",
    );

    const all = said("2028-12-20", sick("2028-02-01", 200));
    expect(all.row).toBe("20 days will be protected after 31 December 2028");
    expect(all.madeUp).toContain(
      "so 20 days will be protected after 31 Dec 2028.",
    );
    expect(all.status).toEqual({
      text: "20 unused, protected after 31 Dec",
      amber: false,
    });
  });

  it("are said to have been once it has ended", () => {
    const all = said("2029-01-10", sick("2028-02-01", 200));
    expect(all.row).toBe("20 days protected after 31 December 2028");
    expect(all.madeUp).toContain("20 days were protected after 31 Dec 2028.");
    expect(all.status!.text).toBe("20 days protected after 31 Dec");
  });

  it("are only said never to lapse where the Worker leaves by their date", () => {
    const { row, status } = said(
      "2028-12-20",
      sick("2028-04-03", 5),
      "2029-01-15",
    );
    expect(row).toBe("won’t lapse, as the Leaving date is 15 Jan 2029");
    expect(status!.text).toBe(
      "20 unused, won’t lapse, as the Leaving date is 15 Jan 2029",
    );
  });
});
