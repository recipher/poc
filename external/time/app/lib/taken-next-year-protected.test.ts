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
import { carriedUsedText, leavesText } from "./leaves-text.ts";
import { employedTo } from "../test/employed-to.ts";

// Protected days of a Type whose leave can be taken only from the next Leave
// year (ADR 0125): what 2028's sickness keeps of the days 2027 earned.

const protecting = {
  carryOver: {
    ...allForAYear,
    protectedBy: [
      { typeId: "sick", expiryMonths: 24 },
      { typeId: "family", expiryMonths: 18 },
    ],
  },
};
const off = (typeId: string, from: string, days: number) =>
  leave(from, days).map((day) => ({ ...day, typeId }));
const sick = (from: string, days: number) => off("sick", from, days);
const in2028 = { on: "2028-11-15", counting: protecting };

describe("carried days about to lapse, in a Leave year with protecting Time off", () => {
  const nextYears = (given: Partial<Parameters<typeof balanceOf>[0]>) =>
    balanceOf({
      ...in2028,
      in: "2029-07-02",
      carryOvers: [carriedFrom2027(20)],
      ...given,
    }).entitlement.carryOvers?.[0];

  it("are expected to be kept in the next, beside what this one earned", () => {
    expect(nextYears({ days: sick("2028-02-01", 200) })).toMatchObject({
      expected: true,
      leftOver: 40,
      days: 20,
      parts: [{ protectorTypeId: "sick", days: 20, useBy: "2030-12-31" }],
    });
  });

  it("are kept only as far as it covered, the longest expiry first, and none it used", () => {
    expect(
      nextYears({
        days: [
          ...off("family", "2028-02-01", 18),
          ...sick("2028-04-03", 5),
          ...leave("2028-06-05", 4),
        ],
      }),
    ).toMatchObject({
      leftOver: 36,
      days: 20,
      parts: [
        { protectorTypeId: "sick", days: 5 },
        { protectorTypeId: "family", days: 11, useBy: "2030-06-30" },
      ],
    });
  });

  it("are the only ones: not this year's own, nor those Protected already, nor those that outlast it", () => {
    expect(
      nextYears({ carryOvers: [], days: sick("2028-02-01", 9) }),
    ).toMatchObject({ days: 20, leftOver: 20 });
    const held: CarryOver = {
      ...carriedFrom2027(0),
      parts: [
        {
          protectorTypeId: "sick",
          protectorName: "Sickness",
          passing: true,
          carriedFrom: "2025-01-01",
          expiryMonths: 24,
          useBy: "2028-12-31",
          days: 6,
          remindedAt: null,
        },
        {
          protectorTypeId: null,
          protectorName: null,
          passing: true,
          carriedFrom: "2026-01-01",
          expiryMonths: 24,
          useBy: "2028-12-31",
          days: 3,
          remindedAt: null,
        },
        {
          protectorTypeId: null,
          protectorName: null,
          passing: true,
          carriedFrom: "2026-06-01",
          expiryMonths: 36,
          useBy: "2029-12-31",
          days: 2,
          remindedAt: null,
        },
      ],
    };
    expect(
      nextYears({ carryOvers: [held], days: sick("2028-02-01", 9) }),
    ).toMatchObject({
      days: 20,
      leftOver: 25,
      parts: [
        { passing: true, days: 2 },
        { passing: false, protectorTypeId: "sick", days: 3 },
      ],
    });
  });
});

describe("the Leave year they were carried into", () => {
  const given = {
    counting: protecting,
    carryOvers: [carriedFrom2027(20)],
    days: [...sick("2028-04-03", 5), ...leave("2028-06-05", 4)],
  };
  const lapsing = { expiryDate: "2028-12-31", used: 4, unused: 16 };

  it("counts them in what its end is forecast to do, and says so of them all year", () => {
    const { yearEnd, entitlement } = balanceOf({ ...given, on: "2028-11-15" });
    expect(yearEnd).toMatchObject({
      left: 36,
      carried: 20,
      protected: 5,
      lapse: 11,
    });
    expect(entitlement.uses).toMatchObject([{ ...lapsing, protected: 5 }]);
    expect(
      balanceOf({ ...given, on: "2028-04-20" }).entitlement.uses,
    ).toMatchObject([{ ...lapsing, protected: 5 }]);
  });

  it("lapses only the rest once it has ended, before and after its Carry-over is fixed", () => {
    const fixed: CarryOver = {
      ...carriedFrom2027(20),
      id: "fixed",
      yearFirstDay: "2028-01-01",
      yearLastDay: "2028-12-31",
      anchor: "2029-01-01",
      rule: protecting.carryOver,
      leftOver: 25,
      parts: [
        {
          protectorTypeId: "sick",
          protectorName: "Sickness",
          carriedFrom: "2028-01-01",
          passing: false,
          expiryMonths: 24,
          useBy: "2030-12-31",
          covered: 5,
          coveredInWeeks: 0,
          days: 5,
          remindedAt: null,
        },
      ],
    };
    for (const carryOvers of [given.carryOvers, [...given.carryOvers, fixed]]) {
      const { left, entitlement } = balanceOf({
        ...given,
        // Whatever the Policy says now, once it's fixed.
        ...(carryOvers.length > 1 && { counting: { canBeTaken: "asEarned" } }),
        carryOvers,
        on: "2029-01-10",
        in: "2028-07-03",
      });
      expect(entitlement.lapse).toBe(11);
      expect(entitlement.uses).toMatchObject([
        { ...lapsing, protected: 5, lapse: 11 },
      ]);
      // Beside the 20 it earned for 2029.
      expect(left).toBe(5);
    }
  });

  it("keeps none for one who leaves by its end, nor for a Type taken as it's earned", () => {
    for (const asked of [
      { leavingDate: "2028-12-31" },
      { counting: { ...protecting, canBeTaken: "asEarned" } },
    ]) {
      const { entitlement } = balanceOf({
        ...given,
        ...asked,
        on: "2028-11-15",
      });
      expect(entitlement.uses![0]).not.toHaveProperty("protected");
    }
  });
});

describe("asking for the days that would be kept", () => {
  it("takes them off what's expected in the next Leave year, across the two", () => {
    const standing = [...sick("2028-04-03", 5), ...leave("2028-06-05", 4)];
    // 14 days in December, of the 16 left of 2027's, and 3 in January.
    const request = [...leave("2028-12-14", 14), ...leave("2029-01-02", 3)];
    const leaves = (awaiting: boolean) =>
      leavesOf(
        ["2028-07-03", "2029-07-02"].map((held) =>
          balanceOf({
            ...in2028,
            in: held,
            carryOvers: [carriedFrom2027(20)],
            days: awaiting ? [...standing, ...request] : standing,
          }),
        ),
        "annual",
        request,
        { awaiting },
      );
    // 2 of the 5 it would protect are still unused, beside the 20 earned.
    expect(leaves(false)[1]).toMatchObject({
      left: 19,
      expected: { days: 22 },
    });
    expect(leaves(true)[1]).toMatchObject({ left: 19, expected: { days: 22 } });
  });
});

describe("the days kept, in words", () => {
  const said = (on: string, days: StandingDay[]) => {
    const balance = balanceOf({
      counting: protecting,
      carryOvers: [carriedFrom2027(20)],
      days,
      on,
      in: "2028-07-03",
    });
    const { entitlement } = balance;
    const [carryOver] = entitlement.carryOvers!;
    const [use] = entitlement.uses!;
    return {
      row: balanceRowsOf(balance, on).carried[0]!,
      madeUp: madeUpText("Annual leave", entitlement, "days").join(" "),
      status: carryOverStatusOf(carryOver!, employedTo(), use, on)!,
      entry: carryOverEntryText(
        carryOver!,
        employedTo(),
        use,
        protecting.carryOver,
      ).join(" "),
    };
  };

  it("are said not to lapse while the year runs", () => {
    const some = said("2028-12-20", sick("2028-04-03", 5));
    expect(some.row).toMatchObject({
      date: "use by 31 Dec, 12 days to go · 5 days will be protected",
      warn: true,
    });
    expect(some.madeUp).toContain(
      "No Time off up to then uses them, so 15 days will lapse unless taken by then, and 5 days will be protected.",
    );
    expect(some.status).toEqual({
      text: "20 unused, use by 31 Dec, 5 days protected",
      amber: true,
    });
    expect(some.entry).toContain(
      "20 days more to use by 31 Dec 2028, or 15 days will lapse, and 5 days will be protected.",
    );

    const all = said("2028-12-20", sick("2028-02-01", 200));
    expect(all.row).toMatchObject({
      date: "20 days will be protected after 31 Dec",
      warn: false,
    });
    expect(all.madeUp).toContain(
      "No Time off up to then uses them, so 20 days will be protected.",
    );
    expect(all.status).toEqual({
      text: "20 unused, protected after 31 Dec",
      amber: false,
    });
    expect(all.entry).toContain(
      "20 days more to use by 31 Dec 2028, or 20 days will be protected.",
    );
  });

  it("are said to be kept once it has ended", () => {
    const some = said("2029-01-10", sick("2028-04-03", 5));
    expect(some.row.date).toBe("15 days lapsed on 31 Dec · 5 days protected");
    expect(some.madeUp).toContain(
      "None were used by then, so 15 days lapsed, and 5 days were protected.",
    );
    expect(some.status.text).toBe("15 days lapsed 31 Dec");
    expect(some.entry).toContain(
      "0 days used by 31 Dec 2028; 15 days lapsed, and 5 days were protected.",
    );

    const all = said("2029-01-10", sick("2028-02-01", 200));
    expect(all.row.date).toBe("20 days protected after 31 Dec");
    expect(all.madeUp).toContain(
      "None were used by then, so 20 days were protected.",
    );
    expect(all.status).toEqual({
      text: "20 days protected after 31 Dec",
      amber: false,
    });
    expect(all.entry).toContain(
      "0 days used by 31 Dec 2028; 20 days were protected.",
    );
  });
});

describe("what an Approver is told a request uses of the days carried in", () => {
  const on = "2028-11-15";
  const request = leave("2028-06-05", 4);
  const told = (carryOver: CarryOver, sickDays: number) => {
    const days = [...sick("2028-01-10", sickDays), ...request];
    const balance = balanceOf({ ...in2028, carryOvers: [carryOver], days });
    return carriedUsedText([balance], "annual", request, days, on);
  };
  const lapse = "carried from 2027, which lapse after 31 Dec 2028.";

  it("leaves out those that sickness would keep anyway", () => {
    expect(told(carriedFrom2027(20), 5)).toEqual([`Uses 4 days ${lapse}`]);
    expect(told(carriedFrom2027(20), 18)).toEqual([`Uses 2 days ${lapse}`]);
    expect(told(carriedFrom2027(20), 30)).toEqual([]);
  });

  it("does so of all that lapse as it ends together, the last used first", () => {
    const withTier: CarryOver = {
      ...carriedFrom2027(3),
      parts: [
        {
          protectorTypeId: null,
          protectorName: null,
          passing: false,
          expiryMonths: 12,
          useBy: "2028-12-31",
          days: 7,
          remindedAt: null,
          tier: 2,
        },
      ],
    };
    expect(told(withTier, 5)).toEqual([
      `Uses 3 days ${lapse}`,
      `Uses 1 day ${lapse}`,
    ]);
    expect(told(withTier, 8)).toEqual([`Uses 2 days ${lapse}`]);
    expect(told(withTier, 30)).toEqual([]);
  });
});

describe("the warning on a request of the days that will lapse", () => {
  const on = "2028-11-15";
  const request = leave("2028-11-20", 2);
  const warned = (
    asked: Partial<Parameters<typeof balanceOf>[0]>,
    days = request,
  ) =>
    leavesText(
      "Annual leave",
      leavesOf([balanceOf({ ...in2028, on, ...asked })], "annual", days),
    ).warnings;
  const lapse = "carried from 2027 will lapse after 31 Dec 2028.";

  it("leaves out those that sickness would keep of what the request leaves", () => {
    const ill = (days: number) =>
      warned({
        carryOvers: [carriedFrom2027(20)],
        days: sick("2028-02-01", days),
      });
    expect(ill(0)).toEqual([`18 days ${lapse}`]);
    expect(ill(10)).toEqual([`8 days ${lapse}`]);
    expect(ill(20)).toEqual([]);
  });

  /** 3 days of a first Tier and 7 of another part, `part` saying which. */
  const withPart = (part: object): CarryOver => ({
    ...carriedFrom2027(3),
    parts: [
      {
        protectorTypeId: null,
        protectorName: null,
        passing: false,
        expiryMonths: 12,
        useBy: "2028-12-31",
        days: 7,
        remindedAt: null,
        ...part,
      },
    ],
  });

  it("shares one count across all that lapse as it ends, as once it's Standing", () => {
    const carryOvers = [withPart({ tier: 2 })];
    // The request takes 2 of the first 3, so 1 and 7 are left.
    for (const [ill, warnings] of [
      [0, [`1 day ${lapse}`, `7 days ${lapse}`]],
      [1, [`7 days ${lapse}`]],
      [5, [`3 days ${lapse}`]],
      [8, []],
    ] as const) {
      const days = sick("2028-02-01", ill);
      expect(warned({ carryOvers, days })).toEqual(warnings);
      const standing = balanceOf({
        ...in2028,
        carryOvers,
        days: [...days, ...request],
      });
      expect(standing.yearEnd?.lapse ?? 0).toBe(8 - ill);
    }
  });

  it("still counts in full those that lapse before its last day", () => {
    expect(
      warned({
        carryOvers: [
          {
            ...carriedFrom2027(20),
            rule: { ...allForAYear, tiers: [{ cap: 20, expiryMonths: 11 }] },
          },
        ],
        days: sick("2028-02-01", 30),
      }),
    ).toEqual(["18 days carried from 2027 will lapse after 30 Nov 2028."]);
  });

  it("still counts in full those already Protected, and those of a Type taken as it's earned", () => {
    const days = sick("2028-02-01", 30);
    expect(
      warned({
        carryOvers: [
          withPart({ protectorTypeId: "sick", protectorName: "Sickness" }),
        ],
        days,
      }),
    ).toEqual([
      "7 days protected by Sickness, from 2027, will lapse after 31 Dec 2028.",
    ]);
    expect(
      warned({
        counting: { ...protecting, canBeTaken: "asEarned" },
        carryOvers: [carriedFrom2027(20)],
        days,
      }),
    ).toEqual([`18 days ${lapse}`]);
  });

  it("says nothing of a leaver's, which they keep", () => {
    expect(
      warned({
        leavingDate: "2028-12-15",
        carryOvers: [carriedFrom2027(20)],
        days: sick("2028-02-01", 5),
      }),
    ).toEqual([]);
  });

  it("counts hours as it does days", () => {
    expect(
      warned({
        counting: { ...protecting, unit: "hours" },
        carryOvers: [carriedFrom2027(20)],
        days: sick("2028-02-01", 10),
      }),
    ).toEqual(["64h carried from 2027 will lapse after 31 Dec 2028."]);
  });
});
