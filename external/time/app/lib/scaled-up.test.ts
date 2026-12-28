// @vitest-environment node
import { describe, expect, it } from "vitest";

import { allowanceStripOf } from "./allowance-strip.ts";
import { balancesOf, entitlementOf, proRatedRule } from "./balances.ts";
import { madeUpText } from "./entitlement-text.ts";
import { noCarryOver, type PerLeaveYear } from "./policies.ts";
import { proRateExample, scaledUpExample } from "./pro-rating.ts";

// A Type that scales up as well as down with the Working pattern, as
// Germany's law gives 24 days on a six-day week where five days give 20.

const year = { start: "2026-01-01", end: "2026-12-31" };
const employment = { startDate: "2020-01-06" };
const fullTimeWeek = { days: 5, minutes: 2400 };

/** The first `days` of the week at 8h, from `from`. */
const daysAWeek = (days: number, from = "2020-01-06") => ({
  id: `${days}-${from}`,
  from,
  weeks: 1,
  minutes: Array.from({ length: 7 }, (_, day) => (day < days ? 480 : 0)),
});
const by = (...patterns: ReturnType<typeof daysAWeek>[]) => ({
  patterns,
  fullTimeWeek,
});
/** 20 days on five a week, scaled up beyond them. */
const germany = {
  allowance: 20,
  scalesUp: true,
  bounds: year,
  employment,
};

describe("An Allowance that scales up as well as down", () => {
  it.each([
    { on: 6, days: 24 },
    { on: 5, days: 20 },
    { on: 3, days: 12 },
  ])("gives someone on $on days a week $days of 20", ({ on, days }) => {
    expect(
      entitlementOf({ ...germany, proRateBy: by(daysAWeek(on)) }).days,
    ).toBe(days);
  });

  it("stops at the Allowance unless it's on", () => {
    const six = { ...germany, proRateBy: by(daysAWeek(6)) };
    expect(entitlementOf({ ...six, scalesUp: false }).days).toBe(20);
    expect(entitlementOf({ ...six, scalesUp: undefined }).days).toBe(20);
  });

  it("goes by hours a week in hours", () => {
    const hours = (days: number) =>
      entitlementOf({
        ...germany,
        unit: "hours",
        allowance: 160 * 60,
        proRateBy: by(daysAWeek(days)),
      }).days;
    // 48h and 24h of 40h: 160h × 1.2 and × 0.6.
    expect(hours(6)).toBe(192 * 60);
    expect(hours(3)).toBe(96 * 60);
  });

  it("never does in calendar days", () => {
    expect(
      entitlementOf({
        ...germany,
        unit: "calendarDays",
        proRateBy: by(daysAWeek(6)),
      }).days,
    ).toBe(20);
  });

  it("weights each pattern by its days, and says so", () => {
    const entitlement = entitlementOf({
      ...germany,
      proRateBy: by(daysAWeek(6), daysAWeek(3, "2026-07-01")),
    });
    // 181 days at 120% and 184 at 60%: 20 × (217.2 + 110.4) / 365 = 17.95.
    expect(entitlement.days).toBe(18);
    expect(madeUpText("Annual leave", entitlement, "days")[1]).toBe(
      "Pro-rated by Working pattern against the Full-time week, at 120% from 1 Jan 2026 and 60% from 1 Jul 2026, it comes to 18 days, rounded up once to the nearest half day.",
    );
  });

  it("scales what a Step gives", () => {
    expect(
      entitlementOf({
        ...germany,
        steps: {
          countFrom: "reachedIn",
          list: [{ months: 60, allowance: 25 }],
        },
        proRateBy: by(daysAWeek(6)),
      }),
    ).toMatchObject({ allowance: 25, days: 30 });
  });

  it("is earned in twelfths of what it scales to", () => {
    const { days, shares } = entitlementOf({
      ...germany,
      accrual: "monthly",
      proRateBy: by(daysAWeek(6)),
      use: { days: [], today: "2026-02-01" },
    });
    expect(days).toBe(24);
    expect(shares).toHaveLength(12);
    for (const share of shares!) expect(share.amount).toBeCloseTo(2, 9);
  });

  it("scales each Tier's cap with it", () => {
    const entitlement = entitlementOf({
      ...germany,
      proRateBy: by(daysAWeek(6)),
    });
    const capOf = (cap: number | "unlimited") =>
      proRatedRule(
        { ...noCarryOver, tiers: [{ cap, expiryMonths: 3 }] },
        entitlement,
        "days",
      ).tiers[0].cap;
    expect(capOf(5)).toBe(6);
    expect(capOf("unlimited")).toBe("unlimited");
  });

  it("says a cap scaled up is what it carried up to", () => {
    const entitlement = entitlementOf({
      ...germany,
      bounds: { start: "2027-01-01", end: "2027-12-31" },
      proRateBy: by(daysAWeek(6)),
      carryOvers: [
        {
          id: "one",
          typeId: "annual",
          yearFirstDay: year.start,
          yearLastDay: year.end,
          anchor: "2027-01-01",
          rule: { ...noCarryOver, tiers: [{ cap: 5, expiryMonths: null }] },
          allowance: 20,
          leftOver: 24,
          days: 6,
          scalesUp: true,
        },
      ],
    });
    expect(entitlement.days).toBe(30);
    expect(madeUpText("Annual leave", entitlement, "days")).toContain(
      "6 days carried over from the Leave year to 31 Dec 2026: 24 days were left, and the Policy carried over up to 6 days.",
    );
  });

  it("is what a closed year's Carry-over stored, whatever the Policy says now", () => {
    const closing = (scalesUp?: true) => ({
      id: "one",
      typeId: "annual",
      yearFirstDay: year.start,
      yearLastDay: year.end,
      anchor: "2027-01-01",
      rule: noCarryOver,
      allowance: 20,
      leftOver: 0,
      days: 0,
      ...(scalesUp && { scalesUp }),
    });
    const six = { ...germany, proRateBy: by(daysAWeek(6)) };
    expect(
      entitlementOf({ ...six, scalesUp: false, carryOvers: [closing(true)] })
        .days,
    ).toBe(24);
    expect(entitlementOf({ ...six, carryOvers: [closing()] }).days).toBe(20);
  });
});

describe("A Balance of a Type that scales up", () => {
  const balanceOf = (of: Partial<PerLeaveYear>, on = 6) =>
    balancesOf({
      leaveYear: { year: 2026, bounds: year },
      types: [
        {
          type: { id: "annual", name: "Annual leave", family: "leave" },
          settings: {
            approval: true,
            backdating: "none",
            counting: {
              per: "leaveYear",
              allowance: 20,
              carryOver: noCarryOver,
              ...of,
            },
          },
        },
      ],
      ...employment,
      days: [],
      today: "2026-06-15",
      ...by(daysAWeek(on)),
    })[0]!;

  it("is read from its settings, and means nothing where it isn't pro-rated", () => {
    expect(balanceOf({ scalesUp: true }).left).toBe(24);
    expect(balanceOf({}).left).toBe(20);
    expect(balanceOf({ scalesUp: true, proRate: false }).left).toBe(20);
    expect(balanceOf({ scalesUp: true, unit: "calendarDays" }).left).toBe(20);
  });

  it("is drawn beside a full-time week, no part taller than the strip", () => {
    const patterns = [daysAWeek(6), daysAWeek(5, "2026-07-01")];
    const [balance] = [
      {
        ...balanceOf({}),
        entitlement: entitlementOf({ ...germany, proRateBy: by(...patterns) }),
      },
    ];
    const parts = allowanceStripOf(balance, {
      patterns,
      workingWeek: [1, 2, 3, 4, 5],
      standardDay: 480,
    });
    expect(parts.map(({ label }) => label)).toEqual([
      "from 1 Jan: 6 days/wk · 120%",
      "from 1 Jul: 5 days/wk",
    ]);
    expect(parts[0]!.height).toBe(1);
    expect(parts[1]!.height).toBeCloseTo(5 / 6, 9);
    // Above full-time all year isn't full-time all year.
    expect(
      allowanceStripOf(balanceOf({ scalesUp: true }), {
        patterns: [daysAWeek(6)],
        workingWeek: [1, 2, 3, 4, 5],
        standardDay: 480,
      }),
    ).toHaveLength(1);
  });
});

describe("What the Type dialog says someone on six days a week gets", () => {
  const twenty = {
    allowance: 20,
    unit: "days",
    fullTimeWeek,
    standardDay: 480,
  } as const;

  it("is more than the Allowance only where it scales up", () => {
    expect(scaledUpExample({ ...twenty, scalesUp: true })).toBe(
      "Of 20 days, a Worker on 6 days a week gets 24 days.",
    );
    expect(scaledUpExample({ ...twenty, scalesUp: false })).toBe(
      "Of 20 days, a Worker on 6 days a week gets 20 days: nobody gets more than the Allowance.",
    );
  });

  it("is by hours a week in hours, and says the week it assumes", () => {
    expect(
      scaledUpExample({
        ...twenty,
        scalesUp: true,
        unit: "hours",
        allowance: 160 * 60,
        fullTimeWeek: null,
      }),
    ).toBe(
      "Of 160h, a Worker on 6 days (48h) a week gets 192h, where the Working week is Monday to Friday.",
    );
  });

  it("says which way it goes before there's an Allowance", () => {
    expect(
      scaledUpExample({ ...twenty, allowance: undefined, scalesUp: true }),
    ).toBe(
      "A Worker on more than the Full-time week gets more than the Allowance.",
    );
    expect(
      scaledUpExample({ ...twenty, allowance: undefined, scalesUp: false }),
    ).toBe("Nobody gets more than the Allowance.");
  });

  it("leaves the part-timer's as it was", () => {
    expect(proRateExample({ ...twenty, proRate: true })).toBe(
      "Against the Full-time week (5 days, 40h): a Worker on Mon–Thu, 7h 30m a day, gets 16 days of 20 days.",
    );
  });
});
