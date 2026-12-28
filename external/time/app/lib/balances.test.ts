// @vitest-environment node
import { describe, expect, it } from "vitest";

import { balanceRowsOf } from "./balance-rows.ts";
import {
  balancesOf as balancesIn,
  earnedBy,
  entitlementOf,
  type NoneYet,
  type Adjustment,
  type StandingDay,
} from "./balances.ts";
import { type Leaves, leavesOf } from "./leaves.ts";
import { carriedUsedText, leavesTableOf, leavesText } from "./leaves-text.ts";
import { leftText, noneYetText, yearEndText } from "./balance-text.ts";
import { madeUpText, sumText } from "./entitlement-text.ts";
import type { CarryOver, YearEnd } from "./carry-overs.ts";
import type { HeldHolidays } from "./floating-holidays.ts";
import { leaveYearsOf } from "./leave-year.ts";
import { doesNotCount, noCarryOver, shownDays } from "./policies.ts";
import { type LeaveYear } from "./leave-year-setting.ts";
import { yearFrom } from "../test/leave-years.ts";

// Entitlements and Balances (ADR 0069): worked out from today's
// Policy, nothing stored.

/** The Balances in the Leave year from `leaveYear` that starts in `year`. */
/** The Leave year before 2026, which every Carry-over here closed. */
const bounds2025 = yearFrom({ day: 1, month: 1 }, 2025).bounds;

const balancesOf = ({
  leaveYear,
  year,
  ...given
}: Omit<Parameters<typeof balancesIn>[0], "leaveYear"> & {
  leaveYear: LeaveYear;
  year: number;
}) => balancesIn({ ...given, leaveYear: yearFrom(leaveYear, year) });

const year2026 = yearFrom({ day: 1, month: 1 }, 2026).bounds;

describe("An Entitlement", () => {
  it("is the whole Allowance for a Worker who started before the Leave year", () => {
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: { startDate: "2020-03-01" },
      }),
    ).toEqual({
      allowance: 25,
      days: 25,
    });
  });

  it("is pro-rated by calendar days from the Start date, rounded up to the nearest half day", () => {
    // 13 April to 31 December is 263 of 365 days: 25 × 263 / 365 = 18.01.
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: { startDate: "2026-04-13" },
      }),
    ).toEqual({
      allowance: 25,
      days: 18.5,
      proRated: {
        from: { day: "2026-04-13", reason: "startDate" },
        days: 263,
        of: 365,
      },
    });
  });

  it("rounds the smallest part of a half day up, and leaves a whole one", () => {
    // 2 July to 31 December is 183 of 365 days: 10 × 183 / 365 = 5.01;
    // 1 July 2028 to 31 December is 184 of 366: 366 × 184 / 366 = 184.
    expect(
      entitlementOf({
        allowance: 10,
        bounds: year2026,
        employment: { startDate: "2026-07-02" },
      }).days,
    ).toBe(5.5);
    expect(
      entitlementOf({
        allowance: 366,
        bounds: yearFrom({ day: 1, month: 1 }, 2028).bounds,
        employment: {
          startDate: "2028-07-01",
        },
      }).days,
    ).toBe(184);
  });

  it("counts the Start date itself and the year's last day", () => {
    expect(
      entitlementOf({
        allowance: 36.5,
        bounds: year2026,
        employment: { startDate: "2026-12-31" },
      }),
    ).toEqual({
      allowance: 36.5,
      days: 0.5,
      proRated: {
        from: { day: "2026-12-31", reason: "startDate" },
        days: 1,
        of: 365,
      },
    });
  });

  it("is none for a Leave year that ended before the Start date", () => {
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: { startDate: "2027-01-01" },
      }),
    ).toEqual({
      allowance: 25,
      days: 0,
      proRated: {
        from: { day: "2027-01-01", reason: "startDate" },
        days: 0,
        of: 365,
      },
    });
  });

  it("is pro-rated within a Leave year that crosses calendar years", () => {
    // 1 April 2026 to 31 March 2027, from 1 October: 182 of 365 days.
    expect(
      entitlementOf({
        allowance: 10,
        bounds: yearFrom({ day: 1, month: 4 }, 2026).bounds,
        employment: {
          startDate: "2026-10-01",
        },
      }),
    ).toEqual({
      allowance: 10,
      days: 5,
      proRated: {
        from: { day: "2026-10-01", reason: "startDate" },
        days: 182,
        of: 365,
      },
    });
  });

  it("is pro-rated by calendar days to the Leaving date, counting it", () => {
    // 1 January to 31 March is 90 of 365 days: 25 × 90 / 365 = 6.16.
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: {
          startDate: "2020-03-01",
          leavingDate: "2026-03-31",
        },
      }),
    ).toEqual({
      allowance: 25,
      days: 6.5,
      proRated: { to: "2026-03-31", days: 90, of: 365 },
    });
  });

  it("is pro-rated from the Start date to the Leaving date when both fall in the Leave year", () => {
    // 13 April to 31 August is 141 of 365 days: 25 × 141 / 365 = 9.66.
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: {
          startDate: "2026-04-13",
          leavingDate: "2026-08-31",
        },
      }),
    ).toEqual({
      allowance: 25,
      days: 10,
      proRated: {
        from: { day: "2026-04-13", reason: "startDate" },
        to: "2026-08-31",
        days: 141,
        of: 365,
      },
    });
  });

  it("is the whole Allowance when the Leaving date is the Leave year's last day or later", () => {
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: {
          startDate: "2020-03-01",
          leavingDate: "2026-12-31",
        },
      }),
    ).toEqual({ allowance: 25, days: 25 });
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: {
          startDate: "2020-03-01",
          leavingDate: null,
        },
      }),
    ).toEqual({ allowance: 25, days: 25 });
  });

  it("is none for a Leave year that starts after the Leaving date", () => {
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: {
          startDate: "2020-03-01",
          leavingDate: "2025-12-31",
        },
      }),
    ).toEqual({
      allowance: 25,
      days: 0,
      proRated: { to: "2025-12-31", days: 0, of: 365 },
    });
  });

  it("is none of an Allowance of none", () => {
    expect(
      entitlementOf({
        allowance: 0,
        bounds: year2026,
        employment: { startDate: "2026-04-13" },
      }).days,
    ).toBe(0);
  });
});

/** An Adjustment of `days` Annual leave anchored to `leaveYearStart`. */
const adjustment = (
  days: number,
  leaveYearStart: string,
  reason = "Carried over from last year",
): Adjustment => ({
  id: `${days}-${leaveYearStart}`,
  typeId: "annual",
  days,
  reason,
  leaveYearStart,
  madeAt: "2026-03-02T10:00:00.000Z",
  madeBy: { name: "Alice" },
});

describe("An Entitlement by Steps", () => {
  /** 25 days, then 26 at 1 year's service and 30 at 5. */
  const steps = {
    countFrom: "reachedIn",
    list: [
      { months: 12, allowance: 26 },
      { months: 60, allowance: 30 },
    ],
  } as const;
  const year2031 = yearFrom({ day: 1, month: 1 }, 2031).bounds;

  it("takes the Step's Allowance for the whole Leave year, upfront", () => {
    expect(
      entitlementOf({
        allowance: 25,
        steps,
        bounds: year2031,
        employment: { startDate: "2026-07-01" },
      }),
    ).toEqual({ allowance: 30, days: 30 });
  });

  it("cuts the figure without the Step down for a Worker who leaves before reaching it", () => {
    // 90 of 365 days of 26: 6.41, rounded up.
    expect(
      entitlementOf({
        allowance: 25,
        steps,
        bounds: year2031,
        employment: { startDate: "2026-07-01", leavingDate: "2031-03-31" },
      }),
    ).toEqual({
      allowance: 26,
      days: 6.5,
      proRated: { to: "2031-03-31", days: 90, of: 365 },
    });
  });

  it("is pro-rated by Working pattern as any Allowance is", () => {
    const { days, allowance } = entitlementOf({
      allowance: 25,
      steps,
      bounds: year2031,
      employment: { startDate: "2026-07-01" },
      proRateBy: {
        patterns: [
          {
            id: "three-days",
            from: "2026-07-01",
            weeks: 1,
            minutes: [480, 480, 480, 0, 0, 0, 0],
          },
        ],
        fullTimeWeek: { days: 5, minutes: 2400 },
      },
    });
    expect({ days, allowance }).toEqual({ days: 18, allowance: 30 });
  });

  it("earns a twelfth of it every month on Accrual, those before the Step included", () => {
    const { shares, days } = entitlementOf({
      allowance: 25,
      steps,
      accrual: "monthly",
      bounds: year2031,
      employment: { startDate: "2026-07-01" },
    });
    expect(days).toBe(30);
    expect(shares).toHaveLength(12);
    expect(shares!.every(({ amount }) => amount === 2.5)).toBe(true);
  });

  it("has Floating Holidays beside it", () => {
    expect(
      entitlementOf({
        allowance: 25,
        steps,
        bounds: year2031,
        employment: { startDate: "2026-07-01" },
        held: {
          worker: { country: "FR", region: null },
          countryYears: [
            {
              country: "FR",
              year: 2031,
              holidays: [
                { name: "Labour Day", date: "2031-05-01", regions: [] },
              ],
            },
          ],
          workingWeek: [1, 2, 3, 4, 5],
        },
      }),
    ).toMatchObject({ allowance: 30, floatingHolidays: 1, days: 31 });
  });

  it("takes the Step of a Service date, which changes neither the days employed nor a Waiting period", () => {
    const employment = { startDate: "2031-03-01" };
    const joining = {
      allowance: 25,
      steps,
      waitingPeriod: {
        length: 6,
        unit: "months",
        variant: "nothingUntilEnd",
      },
      bounds: year2031,
    } as const;
    const without = entitlementOf({ ...joining, employment });
    const credited = entitlementOf({
      ...joining,
      employment: { ...employment, serviceDate: "2026-07-01" },
    });
    // 122 of 365 days, from 1 September: of 25, 8.36; of 30, 10.03.
    expect(without).toMatchObject({ allowance: 25, days: 8.5 });
    expect(credited).toMatchObject({ allowance: 30, days: 10.5 });
    expect(credited.proRated).toEqual(without.proRated);
    expect(credited.waitingPeriod).toEqual({
      yoursFrom: "2031-09-01",
      variant: "nothingUntilEnd",
    });
  });

  it("reads a closed Leave year's Allowance from its Carry-over, never from today's Steps", () => {
    const closed: CarryOver = {
      id: "closed",
      typeId: "annual",
      yearFirstDay: "2031-01-01",
      yearLastDay: "2031-12-31",
      anchor: "2032-01-01",
      rule: noCarryOver,
      allowance: 28,
      leftOver: 28,
      days: 0,
    };
    expect(
      entitlementOf({
        allowance: 25,
        steps,
        bounds: year2031,
        employment: { startDate: "2026-07-01" },
        carryOvers: [closed],
      }),
    ).toEqual({ allowance: 28, days: 28 });
  });
});

describe("A Balance by Steps", () => {
  const steps = {
    countFrom: "reachedIn",
    list: [
      { months: 12, allowance: 26 },
      { months: 24, allowance: 27 },
      { months: 60, allowance: 30 },
    ],
  } as const;
  /** The one Balance of a Worker from 1 July 2026 in the Leave year from 6 April `year`. */
  const inYear = (year: number, carryOvers: CarryOver[] = []) =>
    balancesOf({
      leaveYears: leaveYearsOf({
        leaveYear: { day: 6, month: 4 },
        startDate: "2026-07-01",
        carryOvers,
      }),
      leaveYear: { day: 6, month: 4 },
      types: [
        {
          type: { id: "annual", name: "Annual leave", family: "leave" },
          settings: {
            approval: true,
            backdating: "none",
            counting: {
              per: "leaveYear",
              allowance: 25,
              steps,
              carryOver: noCarryOver,
            },
          },
        },
      ],
      year,
      startDate: "2026-07-01",
      days: [],
      today: "2029-06-15",
      carryOvers,
    })[0]!.entitlement;

  it("says the service behind its Allowance and only the next Step, by the Leave year it counts for", () => {
    expect(inYear(2026).service).toEqual({
      firstStep: 12,
      measuredOn: "2027-04-05",
      next: {
        months: 12,
        allowance: 26,
        reachedOn: "2027-07-01",
        countsFrom: "2027-04-06",
      },
    });
    expect(inYear(2029).service).toEqual({
      step: { months: 24, allowance: 27, reachedOn: "2028-07-01" },
      next: {
        months: 60,
        allowance: 30,
        reachedOn: "2031-07-01",
        countsFrom: "2031-04-06",
      },
    });
    expect(inYear(2031).service).toEqual({
      step: { months: 60, allowance: 30, reachedOn: "2031-07-01" },
    });
  });

  it("reads a closed Leave year's from the Steps its Carry-over stored, with no next, and none where it stored none", () => {
    const closed: CarryOver = {
      id: "closed",
      typeId: "annual",
      yearFirstDay: "2028-04-06",
      yearLastDay: "2029-04-05",
      anchor: "2029-04-06",
      rule: noCarryOver,
      allowance: 22,
      steps: {
        ownAllowance: 20,
        countFrom: "reachedIn",
        list: [
          { months: 18, allowance: 22 },
          { months: 48, allowance: 24 },
        ],
      },
      leftOver: 22,
      days: 0,
    };
    expect(inYear(2028, [closed])).toMatchObject({ allowance: 22 });
    expect(inYear(2028, [closed]).service).toEqual({
      step: { months: 18, allowance: 22, reachedOn: "2028-01-01" },
    });
    const stepless = { ...closed };
    delete stepless.steps;
    expect(inYear(2028, [stepless])).not.toHaveProperty("service");
  });
});

describe("An Entitlement with Adjustments", () => {
  it("adds each Adjustment anchored in the Leave year, of either sign", () => {
    const plus = adjustment(3, "2026-01-01");
    const minus = adjustment(-1.5, "2026-01-01", "Taken in advance");
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: { startDate: "2020-03-01" },
        adjustments: [plus, minus],
      }),
    ).toEqual({
      allowance: 25,
      days: 26.5,
      adjustments: [plus, minus],
    });
  });

  it("adds them to the pro-rated Allowance", () => {
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: { startDate: "2026-04-13" },
        adjustments: [adjustment(3, "2026-01-01")],
      }).days,
    ).toBe(21.5);
  });

  it("leaves out an Adjustment anchored in another Leave year", () => {
    expect(
      entitlementOf({
        allowance: 25,
        bounds: year2026,
        employment: { startDate: "2020-03-01" },
        adjustments: [adjustment(3, "2027-01-01")],
      }),
    ).toEqual({ allowance: 25, days: 25 });
  });

  it("counts an Adjustment in whichever Leave year contains its anchor when the start moves", () => {
    // Made for the Leave year from 1 January 2026; the start moves to 1 April.
    const made = adjustment(3, "2026-01-01");
    const april = (year: number) => yearFrom({ day: 1, month: 4 }, year).bounds;
    expect(
      entitlementOf({
        allowance: 25,
        bounds: april(2025),
        employment: { startDate: "2020-03-01" },
        adjustments: [made],
      }).days,
    ).toBe(28);
    expect(
      entitlementOf({
        allowance: 25,
        bounds: april(2026),
        employment: { startDate: "2020-03-01" },
        adjustments: [made],
      }).days,
    ).toBe(25);
  });
});

describe("An Entitlement's sum", () => {
  it("is nothing where it's the Allowance", () => {
    expect(
      sumText(
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: { startDate: "2020-03-01" },
        }),
        "days",
      ),
    ).toBeUndefined();
  });

  it("shows pro-rating and each Adjustment, signed", () => {
    // 1 April to 31 December is 275 of 365 days: 30 × 275 / 365 = 22.6.
    expect(
      sumText(
        entitlementOf({
          allowance: 30,
          bounds: year2026,
          employment: { startDate: "2026-04-01" },
          adjustments: [adjustment(3, "2026-01-01")],
        }),
        "days",
      ),
    ).toBe("30 → 23 pro-rated +3");
    expect(
      sumText(
        entitlementOf({
          allowance: 30,
          bounds: year2026,
          employment: { startDate: "2026-04-01" },
        }),
        "days",
      ),
    ).toBe("30 → 23 pro-rated");
    expect(
      sumText(
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: { startDate: "2020-03-01" },
          adjustments: [
            adjustment(2, "2026-01-01"),
            adjustment(-2, "2026-01-01"),
          ],
        }),
        "days",
      ),
    ).toBe("25 +2 −2");
  });

  it("shows Floating Holidays beside the Allowance, pro-rated or not", () => {
    expect(
      sumText({ allowance: 25, days: 33, floatingHolidays: 8 }, "days"),
    ).toBe("25 +8 Holidays");
    expect(
      sumText(
        {
          allowance: 30,
          days: 30,
          floatingHolidays: 2,
          proRated: {
            from: { day: "2026-04-01", reason: "startDate" },
            days: 275,
            of: 365,
          },
          adjustments: [adjustment(5, "2026-01-01")],
        },
        "days",
      ),
    ).toBe("30 → 23 pro-rated +2 Holidays +5");
    expect(
      sumText({ allowance: 25, days: 25, floatingHolidays: 0 }, "days"),
    ).toBeUndefined();
  });

  it("shows the days carried over, and any of them lapsed", () => {
    const carried: CarryOver = {
      id: "carried",
      typeId: "annual",
      yearFirstDay: "2025-01-01",
      yearLastDay: "2025-12-31",
      anchor: "2026-01-01",
      rule: {
        tiers: [{ cap: 3, expiryMonths: 3 }],
        deficitCarries: false,
        protectedBy: [],
      },
      allowance: 28,
      leftOver: 4,
      days: 3,
    };
    const used = [
      {
        typeId: "annual",
        state: "recorded" as const,
        date: "2026-02-02",
        amount: 1,
        minutes: 480,
      },
    ];
    expect(
      sumText(
        entitlementOf({
          allowance: 28,
          bounds: year2026,
          employment: { startDate: "2020-03-01" },
          adjustments: [],
          carryOvers: [carried],
          use: {
            days: used,
            today: "2026-06-15",
          },
        }),
        "days",
      ),
    ).toBe("28 +3 carried from 2025 −2 lapsed");
    expect(
      sumText(
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: { startDate: "2020-03-01" },
          adjustments: [],
          carryOvers: [{ ...carried, leftOver: -2, days: -2 }],
        }),
        "days",
      ),
    ).toBe("25 −2 carried from 2025");
  });
});

const annual = { id: "annual", name: "Annual leave", family: "leave" } as const;
const lieu = { id: "lieu", name: "Time off in lieu", family: "leave" } as const;
const sickness = {
  id: "sickness",
  name: "Sickness",
  family: "absence",
} as const;

/** An Effective Policy's Types: Annual leave 25, Time off in lieu 0, Sickness uncounted. */
const types = [
  {
    type: annual,
    settings: {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 25, carryOver: noCarryOver },
    },
  },
  {
    type: lieu,
    settings: {
      approval: true,
      backdating: "none",
      counting: { per: "leaveYear", allowance: 0, carryOver: noCarryOver },
    },
  },
  {
    type: sickness,
    settings: {
      approval: false,
      backdating: "unlimited",
      counting: doesNotCount,
    },
  },
] as const;

/** Counted days of Standing Time off across the end of 2026. */
const days = [
  {
    typeId: "annual",
    state: "recorded",
    date: "2026-03-30",
    amount: 1,
    minutes: 480,
  },
  {
    typeId: "annual",
    state: "approved",
    date: "2026-06-12",
    amount: 1,
    minutes: 480,
  },
  {
    typeId: "annual",
    state: "approved",
    date: "2026-06-15",
    amount: 0.5,
    minutes: 240,
  },
  {
    typeId: "annual",
    state: "approved",
    date: "2026-12-31",
    amount: 1,
    minutes: 480,
  },
  {
    typeId: "annual",
    state: "requested",
    date: "2026-12-30",
    amount: 1,
    minutes: 480,
  },
  {
    typeId: "annual",
    state: "requested",
    date: "2027-01-04",
    amount: 1,
    minutes: 480,
  },
  {
    typeId: "sickness",
    state: "recorded",
    date: "2026-06-01",
    amount: 1,
    minutes: 480,
  },
] as const;

describe("A Worker's Balances with Adjustments", () => {
  it("add the Type's Adjustments anchored in the Leave year to its Entitlement", () => {
    const made = adjustment(3, "2026-01-01");
    const [annual2026, lieu2026] = balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year: 2026,
      startDate: "2020-03-01",
      days,
      today: "2026-06-15",
      adjustments: [made, { ...made, id: "lieu", typeId: "lieu", days: 1.5 }],
    });
    expect(annual2026).toMatchObject({
      entitlement: { days: 28, adjustments: [made] },
      left: 23.5,
    });
    expect(lieu2026).toMatchObject({ entitlement: { days: 1.5 }, left: 1.5 });
  });
});

/** A Carry-over of Annual leave out of 2025 into 2026, as stored. */
const carryOver = (
  days: number,
  allowance = 25,
  expiryMonths: number | null = null,
): CarryOver => ({
  id: `carried-${days}`,
  typeId: "annual",
  yearFirstDay: "2025-01-01",
  yearLastDay: "2025-12-31",
  anchor: "2026-01-01",
  rule: {
    tiers: [{ cap: 5, expiryMonths }],
    deficitCarries: true,
    protectedBy: [],
  },
  allowance,
  leftOver: days,
  days,
});

describe("Monthly Accrual", () => {
  const monthly = {
    leaveYear: { day: 1, month: 1 },
    types: [
      {
        type: annual,
        settings: {
          ...types[0].settings,
          counting: { ...types[0].settings.counting, accrual: "monthly" },
        },
      },
    ],
    year: 2026,
    startDate: "2020-03-01",
    days: [],
    today: "2026-06-15",
  } as const;

  it("earns a twelfth at the end of each month from the Leave year's own start, keeping fractions until the last share", () => {
    const [balance] = balancesOf({
      ...monthly,
      leaveYear: { day: 6, month: 4 },
    });
    expect(balance!.entitlement.shares?.map(({ on }) => on)).toEqual([
      "2026-05-05",
      "2026-06-05",
      "2026-07-05",
      "2026-08-05",
      "2026-09-05",
      "2026-10-05",
      "2026-11-05",
      "2026-12-05",
      "2027-01-05",
      "2027-02-05",
      "2027-03-05",
      "2027-04-05",
    ]);
    expect(earnedBy(balance!, "2026-05-04")).toBe(0);
    expect(earnedBy(balance!, "2026-05-05")).toBeCloseTo(2.0833333333, 9);
    expect(earnedBy(balance!, "2026-10-05")).toBeCloseTo(12.5);
    expect(earnedBy(balance!, "2027-04-04")).toBeCloseTo(22.9166666667, 9);
    expect(earnedBy(balance!, "2027-04-05")).toBe(25);
    expect(balance!.left).toBe(25);
  });

  it("earns only the calendar days from the Start date in a joiner’s first month", () => {
    const [balance] = balancesOf({ ...monthly, startDate: "2026-07-16" });
    // 16 days of July’s 31. Nothing earned in the months before joining.
    expect(balanceRowsOf(balance!, monthly.today).accrual?.line).toBe(
      "Earned so far 0 of 12 · 1.08 more on 31 Jul",
    );
    expect(earnedBy(balance!, "2026-07-30")).toBe(0);
    expect(earnedBy(balance!, "2026-07-31")).toBeCloseTo(1.0752688172, 9);
    expect(earnedBy(balance!, "2026-12-31")).toBe(12);
  });

  it("earns the rest of the Entitlement on the Leaving date, including the rounding up", () => {
    const today = "2026-03-14";
    const leavingDate = "2026-03-15";
    const [balance] = balancesOf({ ...monthly, today, leavingDate });
    // The three monthly shares would give 5.18. The 74 days employed
    // give 5.5 up front, so the last share brings the Worker to 5.5.
    expect(earnedBy(balance!, today)).toBeCloseTo(4.1666666667, 9);
    expect(balanceRowsOf(balance!, today).accrual?.line).toBe(
      "Earned so far 4.17 of 5.5 · 1.33 more on 15 Mar, your Leaving date",
    );
    expect(earnedBy(balance!, leavingDate)).toBe(5.5);
    expect(balanceRowsOf(balance!, leavingDate).accrual).toEqual({
      tick: 1,
      line: "Earned so far 5.5 of 5.5",
    });
  });

  it("names the Leaving date even when it coincides with the Leave year’s end", () => {
    const [balance] = balancesOf({ ...monthly, leavingDate: "2026-12-31" });
    expect(balanceRowsOf(balance!, "2026-12-01").accrual?.line).toBe(
      "Earned so far 22.92 of 25 · 2.08 more on 31 Dec, your Leaving date",
    );
  });

  it("reads as wholly earned from the day after leaving, with any excess simply over", () => {
    const today = "2026-01-03";
    const leaver = {
      ...monthly,
      leavingDate: "2026-01-02",
      days: [{ ...days[0], date: "2026-01-02" }],
    };
    const [before] = balancesOf({ ...leaver, today: "2026-01-01" });
    const [after] = balancesOf({ ...leaver, today });
    expect(balanceRowsOf(before!, today)).not.toHaveProperty("accrual");
    expect(earnedBy(after!, "2026-01-01")).toBe(0.5);
    expect(balanceRowsOf(after!, today)).not.toHaveProperty("accrual");
    expect(leftText(after!.left, "days")).toBe("0.5 days over");
  });

  describe("pro-rated by Working pattern", () => {
    const fullTimeWeek = { days: 5, minutes: 2400 };
    // Full-time to 15 July, then 3 days of 5 from 16 July.
    const patterns = [
      {
        id: "p1",
        from: "2026-07-16",
        weeks: 1,
        minutes: [480, 480, 480, 0, 0, 0, 0],
      },
    ];

    it("earns each month at the patterns in force through it, the last share making up the Entitlement", () => {
      const [balance] = balancesOf({ ...monthly, patterns, fullTimeWeek });
      const earnedIn = (last: string, before: string) =>
        earnedBy(balance!, last) - earnedBy(balance!, before);
      expect(balance!.entitlement.days).toBe(20.5);
      expect(earnedIn("2026-06-30", "2026-05-31")).toBeCloseTo(2.08, 2);
      // 2.08 × (15 + 16 × 0.6) / 31.
      expect(earnedIn("2026-07-31", "2026-06-30")).toBeCloseTo(1.65, 2);
      expect(earnedIn("2026-08-31", "2026-07-31")).toBeCloseTo(1.25, 9);
      expect(earnedBy(balance!, "2026-11-30")).toBeCloseTo(19.15, 2);
      expect(balanceRowsOf(balance!, "2026-12-01").accrual?.line).toBe(
        "Earned so far 19.15 of 20.5 · 1.35 more on 31 Dec",
      );
      expect(earnedBy(balance!, "2026-12-31")).toBe(20.5);
    });

    it("reworks the open year's shares from a pattern's date, as if it had always held", () => {
      const [before] = balancesOf({ ...monthly, fullTimeWeek });
      const [after] = balancesOf({ ...monthly, patterns, fullTimeWeek });
      expect(earnedBy(after!, "2026-06-30")).toBe(
        earnedBy(before!, "2026-06-30"),
      );
      expect(balanceRowsOf(after!, monthly.today).accrual?.line).toBe(
        "Earned so far 10.42 of 20.5 · 2.08 more on 30 Jun",
      );
      expect(earnedBy(after!, "2026-07-31")).toBeLessThan(
        earnedBy(before!, "2026-07-31"),
      );
    });

    it("takes every month at a ratio of 1 for a Type its Policy doesn't pro-rate", () => {
      const [balance] = balancesOf({
        ...monthly,
        types: [
          {
            ...monthly.types[0],
            settings: {
              ...monthly.types[0].settings,
              counting: {
                ...monthly.types[0].settings.counting,
                proRate: false,
              },
            },
          },
        ],
        patterns,
        fullTimeWeek,
      });
      expect(balance!.entitlement.days).toBe(25);
      expect(earnedBy(balance!, "2026-08-31")).toBeCloseTo(16.6666666667, 9);
    });
  });

  it("earns a Type in hours in minutes, shown to the minute", () => {
    const [balance] = balancesOf({
      ...monthly,
      types: [
        {
          ...monthly.types[0],
          settings: {
            ...monthly.types[0].settings,
            counting: {
              ...monthly.types[0].settings.counting,
              unit: "hours",
              allowance: 200 * 60,
            },
          },
        },
      ],
      startDate: "2026-07-16",
    });
    // 200h ÷ 12 × 16/31 of July: 516.13 minutes.
    expect(earnedBy(balance!, "2026-07-31")).toBeCloseTo(516.1290322581, 9);
    expect(balanceRowsOf(balance!, "2026-08-01").accrual?.line).toBe(
      "Earned so far 8h 36m of 92h 37m · 16h 40m more on 31 Aug",
    );
  });

  it("earns Carry-over, Floating Holidays and Adjustments whole alongside the Allowance", () => {
    const [balance] = balancesOf({
      ...monthly,
      carryOvers: [carryOver(3)],
      adjustments: [adjustment(2, "2026-01-01")],
      floatingInto: {
        typeId: annual.id,
        held: {
          worker: { country: "GB", region: null },
          workingWeek: [1, 2, 3, 4, 5],
          countryYears: [
            {
              country: "GB",
              year: 2026,
              holidays: [
                { name: "Christmas Day", date: "2026-12-25", regions: [] },
              ],
            },
          ],
        },
      },
    });
    expect(earnedBy(balance!, "2026-06-30")).toBeCloseTo(18.5);
    expect(earnedBy(balance!, "2026-12-31")).toBe(31);
    // The bar for This year's has 28 days. The 3 carried have their own.
    expect(balanceRowsOf(balance!, "2026-06-30").accrual).toEqual({
      tick: expect.closeTo(0.55357143, 7),
      line: "Earned so far 18.5 of 31 · 2.08 more on 31 Jul",
    });
  });

  it("reads a closed year as wholly earned even without a Carry-over, just like an upfront Type", () => {
    const today = "2027-01-01";
    const [closed] = balancesOf({ ...monthly, today });
    const [upfront] = balancesOf({ ...monthly, types });
    expect(earnedBy(closed!, "2026-03-12")).toBe(25);
    expect(balanceRowsOf(closed!, today)).not.toHaveProperty("accrual");
    expect(earnedBy(upfront!, "2026-03-12")).toBe(25);
    expect(balanceRowsOf(upfront!, monthly.today)).not.toHaveProperty(
      "accrual",
    );
  });

  it("marks the bar at what's earned today and shows the next share, rounding only the line", () => {
    const [balance] = balancesOf(monthly);
    expect(balanceRowsOf(balance!, monthly.today).accrual).toEqual({
      tick: expect.closeTo(0.4166666667, 9),
      line: "Earned so far 10.42 of 25 · 2.08 more on 30 Jun",
    });
    expect(balanceRowsOf(balance!, "2026-12-31").accrual).toEqual({
      tick: 1,
      line: "Earned so far 25 of 25",
    });
  });

  it("starts a future Leave year with nothing earned yet, even with an Adjustment", () => {
    const [balance] = balancesOf({
      ...monthly,
      year: 2027,
      adjustments: [adjustment(2, "2027-01-01")],
    });
    expect(balanceRowsOf(balance!, monthly.today).accrual).toEqual({
      tick: 0,
      line: "Earned so far 0 of 27 · 2.08 more on 31 Jan",
    });
  });

  describe("paused by other Types", () => {
    const unpaid = {
      id: "unpaid",
      name: "Unpaid leave",
      family: "leave",
    } as const;
    const parental = {
      id: "parental",
      name: "Parental leave",
      family: "leave",
    } as const;
    /** Annual leave of `allowance` a Leave year, paused by Unpaid and Parental leave. */
    const pausedBy = (
      allowance: number,
      accrual: "monthly" | "upfront" = "monthly",
    ) => [
      {
        type: annual,
        settings: {
          ...types[0].settings,
          counting: {
            ...types[0].settings.counting,
            allowance,
            accrual,
            pausedBy: [unpaid.id, parental.id],
          },
        },
      },
    ];
    /** Standing Time off of `type` from `firstDay` to `lastDay`, whole days. */
    const off = (
      type: { id: string; name: string },
      firstDay: string,
      lastDay: string,
      more: Partial<{
        state: "requested" | "approved" | "recorded";
        startsAfternoon: boolean;
        endsMorning: boolean;
      }> = {},
    ) => ({
      typeId: type.id,
      typeName: type.name,
      state: "approved" as const,
      firstDay,
      lastDay,
      startsAfternoon: false,
      endsMorning: false,
      ...more,
    });

    it("cuts a month's share by its calendar days paused, weekends included, and the year's Entitlement with it", () => {
      const [balance] = balancesOf({
        ...monthly,
        types: pausedBy(24),
        pausing: [off(unpaid, "2026-11-02", "2026-11-13")],
      });
      // 12 of November's 30 days paused: 2 × 18/30.
      expect(
        earnedBy(balance!, "2026-11-30") - earnedBy(balance!, "2026-10-31"),
      ).toBeCloseTo(1.2, 9);
      expect(earnedBy(balance!, "2026-10-31")).toBeCloseTo(20, 9);
      expect(balance!.entitlement.days).toBeCloseTo(23.2, 9);
      expect(earnedBy(balance!, "2026-12-31")).toBeCloseTo(23.2, 9);
      expect(balance!.left).toBeCloseTo(23.2, 9);
    });

    it("earns nothing for a whole month of Parental leave, about 22.92 for the year", () => {
      const [balance] = balancesOf({
        ...monthly,
        types: pausedBy(25),
        pausing: [
          off(parental, "2026-06-01", "2026-06-30", { state: "recorded" }),
        ],
      });
      expect(earnedBy(balance!, "2026-06-30")).toBe(
        earnedBy(balance!, "2026-05-31"),
      );
      expect(balance!.entitlement.days).toBeCloseTo(22.9166666667, 9);
      expect(balanceRowsOf(balance!, monthly.today).accrual?.line).toBe(
        "Earned so far 10.42 of 22.92 · 2.08 more on 31 Jul",
      );
    });

    it("pauses nothing for Time off covering only part of a day, or still awaiting a decision", () => {
      const [balance] = balancesOf({
        ...monthly,
        types: pausedBy(24),
        pausing: [
          off(unpaid, "2026-11-02", "2026-11-02", { startsAfternoon: true }),
          off(unpaid, "2026-11-05", "2026-11-05", { endsMorning: true }),
          off(unpaid, "2026-11-16", "2026-11-20", { state: "requested" }),
        ],
      });
      expect(balance!.entitlement.days).toBe(24);
      expect(balance!.entitlement).not.toHaveProperty("paused");
    });

    it("pauses only the whole days of Time off that starts or ends with a half day", () => {
      const [balance] = balancesOf({
        ...monthly,
        types: pausedBy(24),
        pausing: [
          off(unpaid, "2026-11-01", "2026-11-04", {
            startsAfternoon: true,
            endsMorning: true,
          }),
        ],
      });
      // 2 and 3 November: 2 × 2/30 off.
      expect(balance!.entitlement.days).toBeCloseTo(24 - 2 / 15, 9);
    });

    it("ignores the list on an upfront Type, keeping its Entitlement whole", () => {
      const [balance] = balancesOf({
        ...monthly,
        types: pausedBy(24, "upfront"),
        pausing: [off(unpaid, "2026-11-02", "2026-11-13")],
      });
      expect(balance!.entitlement.days).toBe(24);
      expect(balance!.entitlement).not.toHaveProperty("paused");
    });

    it("keeps the Entitlement cut after the Leaving date, when the year reads as wholly earned", () => {
      const [balance] = balancesOf({
        ...monthly,
        types: pausedBy(24),
        leavingDate: "2026-11-30",
        today: "2026-12-10",
        pausing: [off(unpaid, "2026-11-02", "2026-11-13")],
      });
      expect(balance!.entitlement.days).toBeCloseTo(21.2, 9);
      expect(balanceRowsOf(balance!, "2026-12-10")).not.toHaveProperty(
        "accrual",
      );
    });

    it("names the paused days in the Entitlement's explanation and sum", () => {
      const [balance] = balancesOf({
        ...monthly,
        types: pausedBy(24),
        pausing: [
          off(unpaid, "2026-11-02", "2026-11-13"),
          off(parental, "2026-12-21", "2027-01-08"),
        ],
      });
      // 11 of December's 31 days: 2 × 11/31 more off.
      expect(madeUpText("Annual leave", balance!.entitlement, "days")).toEqual([
        "The Policy gives 24 days of Annual leave a Leave year.",
        "Accrual pauses on 23 days, while on Unpaid leave from 2 Nov 2026 to 13 Nov 2026 and Parental leave from 21 Dec 2026 to 31 Dec 2026, so it earns 1.51 days less.",
      ]);
      expect(sumText(balance!.entitlement, "days")).toBe("24 −1.51 paused");
    });

    it("sums to the Entitlement shown where both round up", () => {
      const [balance] = balancesOf({
        ...monthly,
        types: pausedBy(22.5),
        pausing: [off(parental, "2026-06-01", "2026-06-30")],
      });
      // 22.5 less 1.875 is 20.625.
      expect(shownDays(balance!.entitlement.days)).toBe(20.63);
      expect(sumText(balance!.entitlement, "days")).toBe("22.5 −1.87 paused");
      expect(
        madeUpText("Annual leave", balance!.entitlement, "days")[1],
      ).toMatch(/, so it earns 1\.87 days less\.$/);
    });

    describe("in a closed Leave year", () => {
      // 2025, closed by its Carry-over, read on 15 June 2026.
      const closedYear = {
        ...monthly,
        types: pausedBy(25),
        year: 2025,
        pausing: [
          off(parental, "2025-06-01", "2025-06-30", { state: "recorded" }),
        ],
      };
      const stored: CarryOver = {
        ...carryOver(5, 25),
        pausedBy: [parental.id],
      };

      it("stays cut by its paused days, by the list its Carry-over stored, rounded up to the half day", () => {
        // 22.92 earned, rounded up, even though today's Policy is upfront.
        const [closed] = balancesOf({
          ...closedYear,
          types: pausedBy(25, "upfront"),
          carryOvers: [stored],
        });
        expect(closed!.entitlement.days).toBe(23);
        expect(balanceRowsOf(closed!, monthly.today)).not.toHaveProperty(
          "accrual",
        );
        // One stored with no list, or before they were stored, pauses nothing.
        const [none] = balancesOf({
          ...closedYear,
          carryOvers: [carryOver(5, 25)],
        });
        expect(none!.entitlement.days).toBe(25);
        expect(none!.entitlement).not.toHaveProperty("paused");
      });

      it("names the paused days and the rounding in the Entitlement's explanation and sum", () => {
        const [closed] = balancesOf({ ...closedYear, carryOvers: [stored] });
        expect(madeUpText("Annual leave", closed!.entitlement, "days")).toEqual(
          [
            "The Policy gives 25 days of Annual leave a Leave year.",
            "Accrual paused on 30 days, while on Parental leave from 1 Jun 2025 to 30 Jun 2025, so it earns 2.08 days less, rounded up to 23.",
          ],
        );
        expect(sumText(closed!.entitlement, "days")).toBe("25 −2 paused");
      });

      it("sums to the Allowance alone where rounding gives back all that a pause took off", () => {
        // A day of June: 0.07 off, so 24.93, rounded up to 25.
        const [closed] = balancesOf({
          ...closedYear,
          pausing: [off(parental, "2025-06-02", "2025-06-02")],
          carryOvers: [stored],
        });
        expect(closed!.entitlement.days).toBe(25);
        expect(closed!.entitlement.paused!.cut).toBeCloseTo(0.0694, 4);
        expect(sumText(closed!.entitlement, "days")).toBeUndefined();
      });

      it("cuts each of two Leave years a pause spans only by its own calendar days", () => {
        const spanning = [
          off(parental, "2025-12-01", "2026-01-31", { state: "recorded" }),
        ];
        // December's 31 days of 31 in 2025: 22.92, rounded up.
        const [closed] = balancesOf({
          ...closedYear,
          pausing: spanning,
          carryOvers: [stored],
        });
        expect(closed!.entitlement.days).toBe(23);
        expect(closed!.entitlement.paused).toMatchObject({ days: 31 });
        // January's in 2026, still open: fractions kept.
        const [open] = balancesOf({
          ...closedYear,
          year: 2026,
          pausing: spanning,
          carryOvers: [stored],
        });
        expect(open!.entitlement.paused).toMatchObject({ days: 31 });
        expect(open!.entitlement.days).toBeCloseTo(25 - 25 / 12 + 5, 9);
      });
    });
  });
});

describe("A Waiting period", () => {
  /** Annual leave as a Policy sets it, with `counting`'s settings over it. */
  const waiting = (counting: Record<string, unknown>) => ({
    leaveYear: { day: 1, month: 1 },
    types: [
      {
        type: annual,
        settings: {
          ...types[0].settings,
          counting: { ...types[0].settings.counting, ...counting },
        },
      },
    ],
    year: 2026,
    startDate: "2026-03-01",
    days: [],
    today: "2026-04-15",
  });
  const twoMonths = (variant: "nothingUntilEnd" | "creditedAtEnd") => ({
    length: 2,
    unit: "months",
    variant,
  });

  it("earns nothing on Accrual until it ends, then earns from that day as a later Start date would", () => {
    const [balance] = balancesOf(
      waiting({
        accrual: "monthly",
        waitingPeriod: twoMonths("nothingUntilEnd"),
      }) as Parameters<typeof balancesOf>[0],
    );
    // Cut down from 1 May: 245 of 365 days, 16.78 rounded up.
    expect(balance!.entitlement.days).toBe(17);
    expect(earnedBy(balance!, "2026-05-30")).toBe(0);
    expect(earnedBy(balance!, "2026-05-31")).toBeCloseTo(2.0833333333, 9);
    expect(earnedBy(balance!, "2026-12-31")).toBe(17);
    expect(balanceRowsOf(balance!, "2026-04-15").accrual?.line).toBe(
      "Earned so far 0 of 17 · 2.08 more on 31 May",
    );
  });

  it("gives an upfront Type nothing until it ends, then the Entitlement cut down from that day, whole", () => {
    const settings = { waitingPeriod: twoMonths("nothingUntilEnd") };
    const [balance] = balancesOf(
      waiting(settings) as Parameters<typeof balancesOf>[0],
    );
    expect(balance!.entitlement.days).toBe(17);
    expect(earnedBy(balance!, "2026-04-30")).toBe(0);
    expect(earnedBy(balance!, "2026-05-01")).toBe(17);
    expect(balanceRowsOf(balance!, "2026-04-15").accrual?.line).toBe(
      "Earned so far 0 of 17 · All 17 is yours on 1 May 2026, once the Waiting period is over",
    );
    const [after] = balancesOf({
      ...waiting(settings),
      today: "2026-05-01",
    } as Parameters<typeof balancesOf>[0]);
    expect(balanceRowsOf(after!, "2026-05-01")).not.toHaveProperty("accrual");
  });

  it("earns on Accrual from the Start date, crediting what's earned by the day it ends as one sum", () => {
    const [balance] = balancesOf(
      waiting({
        accrual: "monthly",
        waitingPeriod: twoMonths("creditedAtEnd"),
      }) as Parameters<typeof balancesOf>[0],
    );
    // Cut down only by the Start date: 306 of 365 days, 20.96 rounded up.
    expect(balance!.entitlement.days).toBe(21);
    expect(earnedBy(balance!, "2026-04-30")).toBe(0);
    // March's and April's shares, on 1 May.
    expect(earnedBy(balance!, "2026-05-01")).toBeCloseTo(4.1666666667, 9);
    expect(earnedBy(balance!, "2026-05-31")).toBeCloseTo(6.25, 9);
    expect(earnedBy(balance!, "2026-12-31")).toBe(21);
    expect(balanceRowsOf(balance!, "2026-04-15").accrual).toEqual({
      tick: 0,
      line: "Earned so far 0 of 21 · 4.17 is yours on 1 May 2026, once the Waiting period is over, then 2.08 more on 31 May",
    });
    expect(balanceRowsOf(balance!, "2026-05-01").accrual?.line).toBe(
      "Earned so far 4.17 of 21 · 2.08 more on 31 May",
    );
  });

  describe("as Japan: upfront, 10 days, 6 months, credited once it's over", () => {
    const japan = {
      waitingPeriod: { length: 6, unit: "months", variant: "creditedAtEnd" },
      allowance: 10,
    };
    const joiner = {
      ...waiting(japan),
      startDate: "2025-10-01",
    } as Parameters<typeof balancesOf>[0];

    it("holds the first Leave year's part, to be carried, until it ends in the next", () => {
      const [first] = balancesOf({
        ...joiner,
        year: 2025,
        today: "2025-12-01",
      });
      // 92 of 365 days, 2.52 rounded up.
      expect(first!.entitlement.days).toBe(3);
      expect(earnedBy(first!, "2025-12-31")).toBe(0);
      expect(balanceRowsOf(first!, "2025-12-01").accrual?.line).toBe(
        "Earned so far 0 of 3 · All 3 is yours on 1 Apr 2026, once the Waiting period is over",
      );
    });

    it("holds the next Leave year's whole Entitlement, and the days carried into it, until it ends", () => {
      const [balance] = balancesOf({
        ...joiner,
        today: "2026-02-15",
        carryOvers: [carryOver(3, 10)],
      });
      expect(balance!.entitlement.days).toBe(13);
      expect(earnedBy(balance!, "2026-03-31")).toBe(0);
      expect(earnedBy(balance!, "2026-04-01")).toBe(13);
      expect(balanceRowsOf(balance!, "2026-02-15").accrual?.line).toBe(
        "Earned so far 0 of 13 · All 13 is yours on 1 Apr 2026, once the Waiting period is over",
      );
    });

    it("reads a closed Leave year by the Waiting period its Carry-over stored, never today's Policy", () => {
      // Today's Policy earns nothing until its end, 1 April 2026: none of
      // 2025.
      const today = {
        ...joiner,
        ...waiting({
          ...japan,
          waitingPeriod: { ...japan.waitingPeriod, variant: "nothingUntilEnd" },
        }),
        startDate: "2025-10-01",
        year: 2025,
      } as Parameters<typeof balancesOf>[0];
      const outOf2025 = carryOver(1.5, 10);
      const stored: CarryOver = {
        ...outOf2025,
        waitingPeriod: { length: 6, unit: "months", variant: "creditedAtEnd" },
      };
      const [open] = balancesOf(today);
      expect(open!.entitlement.days).toBe(0);
      // 92 of 365 days, 2.52 rounded up, as when it was fixed.
      const [closed] = balancesOf({ ...today, carryOvers: [stored] });
      expect(closed!.entitlement.days).toBe(3);
      // Time off entered into it, closed, is never taken before it's earned.
      const december = [{ date: "2025-12-15", amount: 1, minutes: 480 }];
      expect(leavesOf([closed!], "annual", december)[0]).not.toHaveProperty(
        "beforeEarned",
      );
      // One made before Carry-overs stored it reads as having none.
      const [before] = balancesOf({ ...today, carryOvers: [outOf2025] });
      expect(before!.entitlement.days).toBe(3);
    });

    it("leaves a Leave year after it as upfront as any", () => {
      const [balance] = balancesOf({ ...joiner, year: 2027 });
      expect(balance!.entitlement).toEqual({ allowance: 10, days: 10 });
    });
  });

  it("gives none of the Allowance when a Leaving date cuts it short, under either variant", () => {
    for (const variant of ["nothingUntilEnd", "creditedAtEnd"] as const) {
      for (const accrual of ["monthly", "upfront"] as const) {
        const [balance] = balancesOf({
          ...waiting({ accrual, waitingPeriod: twoMonths(variant) }),
          leavingDate: "2026-04-30",
          days: [{ ...days[0], date: "2026-04-10" }],
          adjustments: [adjustment(2, "2026-01-01")],
        } as Parameters<typeof balancesOf>[0]);
        expect(balance!.entitlement.days).toBe(2);
        expect(balance!.left).toBe(1);
        expect(balanceRowsOf(balance!, "2026-04-15")).not.toHaveProperty(
          "accrual",
        );
        expect(
          madeUpText("Annual leave", balance!.entitlement, "days"),
        ).toContain(
          "The Leaving date, 30 Apr 2026, comes before the Waiting period is over on 30 Apr 2026, so none of it became theirs.",
        );
      }
    }
  });

  it("says the share after what's credited, on the Leaving date where that holds it", () => {
    const [balance] = balancesOf({
      ...waiting({
        accrual: "monthly",
        waitingPeriod: twoMonths("creditedAtEnd"),
      }),
      leavingDate: "2026-05-20",
    } as Parameters<typeof balancesOf>[0]);
    // 1 March to 20 May is 81 of 365 days: 5.55, rounded up to 6. March's
    // and April's shares are credited on 1 May, and May's, the last, is
    // what's left: 6 less 4.17.
    expect(balanceRowsOf(balance!, "2026-04-15").accrual?.line).toBe(
      "Earned so far 0 of 6 · 4.17 is yours on 1 May 2026, once the Waiting period is over, then 1.83 more on 20 May, your Leaving date",
    );
  });

  it("counts it whole when the Leaving date is the first day after it", () => {
    const [balance] = balancesOf({
      ...waiting({
        accrual: "upfront",
        waitingPeriod: twoMonths("nothingUntilEnd"),
      }),
      leavingDate: "2026-05-01",
    } as Parameters<typeof balancesOf>[0]);
    expect(balance!.entitlement.waitingPeriod).not.toHaveProperty("cutShortBy");
    expect(
      madeUpText("Annual leave", balance!.entitlement, "days").join(" "),
    ).not.toContain("none of it became theirs");
  });

  it("is theirs from the month's last day when the same date months on doesn't exist", () => {
    const [balance] = balancesOf({
      ...waiting({
        waitingPeriod: { length: 6, unit: "months", variant: "creditedAtEnd" },
        allowance: 10,
      }),
      startDate: "2025-08-31",
      today: "2026-02-01",
    } as Parameters<typeof balancesOf>[0]);
    expect(earnedBy(balance!, "2026-02-27")).toBe(0);
    expect(earnedBy(balance!, "2026-02-28")).toBe(10);
    expect(balanceRowsOf(balance!, "2026-02-01").accrual?.line).toBe(
      "Earned so far 0 of 10 · All 10 is yours on 28 Feb 2026, once the Waiting period is over",
    );
  });

  it("counts weeks from the Start date as it counts months", () => {
    const [balance] = balancesOf({
      ...waiting({
        waitingPeriod: { length: 6, unit: "weeks", variant: "creditedAtEnd" },
        allowance: 10,
      }),
      startDate: "2025-12-29",
      today: "2026-01-15",
    } as Parameters<typeof balancesOf>[0]);
    // Monday 29 December plus 6 weeks: theirs from Monday 9 February.
    expect(earnedBy(balance!, "2026-02-08")).toBe(0);
    expect(earnedBy(balance!, "2026-02-09")).toBe(10);
  });

  it("says the Entitlement is cut down from the day after it under the first variant", () => {
    const [balance] = balancesOf(
      waiting({
        waitingPeriod: twoMonths("nothingUntilEnd"),
      }) as Parameters<typeof balancesOf>[0],
    );
    expect(madeUpText("Annual leave", balance!.entitlement, "days")).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The day after the Waiting period, 1 May 2026, leaves 245 of the Leave year’s 365 days, so it’s pro-rated to 17 days, rounded up to the nearest half day.",
    ]);
  });

  it("warns of Time off within it as taken before it's earned", () => {
    const balances = balancesOf(
      waiting({
        waitingPeriod: twoMonths("creditedAtEnd"),
      }) as Parameters<typeof balancesOf>[0],
    );
    const request = [
      { date: "2026-04-20", amount: 1, minutes: 480 },
      { date: "2026-04-21", amount: 1, minutes: 480 },
    ];
    expect(
      leavesText("Annual leave", leavesOf(balances, "annual", request)),
    ).toEqual({
      leaves: [
        "Leaves 19 days of Annual leave in the Leave year to 31 Dec 2026.",
      ],
      warnings: [
        "That’s 2 days more Annual leave than will have been earned by 21 Apr.",
      ],
    });
    const after = [{ date: "2026-05-04", amount: 1, minutes: 480 }];
    expect(leavesOf(balances, "annual", after)[0]).not.toHaveProperty(
      "beforeEarned",
    );
  });

  it("still warns of Time off backdated into it once it has ended, on an upfront Type", () => {
    const balances = balancesOf({
      ...waiting({ waitingPeriod: twoMonths("creditedAtEnd") }),
      today: "2026-06-15",
    } as Parameters<typeof balancesOf>[0]);
    const request = [{ date: "2026-04-20", amount: 1, minutes: 480 }];
    expect(
      leavesText("Annual leave", leavesOf(balances, "annual", request)),
    ).toEqual({
      leaves: [
        "Leaves 20 days of Annual leave in the Leave year to 31 Dec 2026.",
      ],
      warnings: [
        "That’s 1 day more Annual leave than will have been earned by 20 Apr.",
      ],
    });
    // The card says nothing more of Accrual once it has ended.
    expect(balanceRowsOf(balances[0]!, "2026-06-15")).not.toHaveProperty(
      "accrual",
    );
  });

  it("never warns in a Leave year after a Leaving date that cut it short", () => {
    const balances = balancesOf({
      ...waiting({ waitingPeriod: twoMonths("creditedAtEnd") }),
      leavingDate: "2026-04-30",
      today: "2026-06-15",
    } as Parameters<typeof balancesOf>[0]);
    const request = [{ date: "2026-04-20", amount: 1, minutes: 480 }];
    expect(leavesOf(balances, "annual", request)[0]).not.toHaveProperty(
      "beforeEarned",
    );
  });
});

describe("A Worker's Balances with Carry-overs", () => {
  const balances = (
    year: number,
    carryOvers: readonly CarryOver[],
    today = "2026-06-15",
  ) =>
    balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year,
      startDate: "2020-03-01",
      days,
      today,
      carryOvers,
    });

  it("add the days carried into the Leave year the anchor falls in", () => {
    const carried = carryOver(3);
    const [annual2026, lieu2026] = balances(2026, [carried]);
    expect(annual2026).toMatchObject({
      entitlement: { allowance: 25, days: 28, carryOvers: [carried] },
      left: 23.5,
    });
    // It's Annual leave's alone.
    expect(lieu2026!.entitlement).toEqual({ allowance: 0, days: 0 });
    // Nor does it count in the Leave year after.
    expect(balances(2027, [carried])[0]!.entitlement).toEqual({
      allowance: 25,
      days: 25,
    });
  });

  it("hold the whole Carry-over until its expiry date passes, and less its Lapse after", () => {
    // 5 days for 3 months: Time off to 31 March 2026 uses 1 of them.
    const carried = carryOver(5, 25, 3);
    expect(balances(2026, [carried], "2026-03-31")[0]).toMatchObject({
      entitlement: { days: 30, lapse: 0 },
      left: 25.5,
    });
    expect(balances(2026, [carried])[0]).toMatchObject({
      entitlement: { days: 26, lapse: 4 },
      left: 21.5,
    });
  });

  it("take a deficit carried off the Leave year, as days below nothing", () => {
    expect(balances(2026, [carryOver(-2)])[0]).toMatchObject({
      entitlement: { days: 23 },
      left: 18.5,
    });
  });

  it("read a closed Leave year's Allowance from its Carry-over, whatever the Policy says now", () => {
    // The Policy says 25 now; 2025 ended with an Allowance of 20.
    const [annual2025, lieu2025] = balances(2025, [carryOver(3, 20)]);
    expect(annual2025!.entitlement).toEqual({ allowance: 20, days: 20 });
    // A Type with no Carry-over out of the year reads today's Policy.
    expect(lieu2025!.entitlement).toEqual({ allowance: 0, days: 0 });
    expect(balances(2025, [])[0]!.entitlement).toEqual({
      allowance: 25,
      days: 25,
    });
  });

  it("pro-rate a closed Leave year's stored Allowance", () => {
    // Started 1 July 2025: 184 of 365 days, 20 × 184 / 365 = 10.08.
    const [annual2025] = balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year: 2025,
      startDate: "2025-07-01",
      days: [],
      today: "2026-06-15",
      carryOvers: [carryOver(3, 20)],
    });
    expect(annual2025!.entitlement).toMatchObject({
      allowance: 20,
      days: 10.5,
    });
  });
});

describe("A Worker's Balances with Floating Holidays", () => {
  /** GB's Holidays in 2026 that fall on a weekday, and one on a Saturday. */
  const held: HeldHolidays = {
    worker: { country: "GB", region: null },
    workingWeek: [1, 2, 3, 4, 5],
    countryYears: [
      {
        country: "GB",
        year: 2026,
        holidays: [
          { name: "New Year's Day", date: "2026-01-01", regions: [] },
          { name: "Good Friday", date: "2026-04-03", regions: [] },
          { name: "A Saturday", date: "2026-06-13", regions: [] },
          { name: "Christmas Day", date: "2026-12-25", regions: [] },
        ],
      },
    ],
  };
  const balances = (
    year: number,
    {
      startDate = "2020-03-01",
      today = "2026-06-15",
    }: { startDate?: string; today?: string } = {},
  ) =>
    balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year,
      startDate,
      days,
      today,
      floatingInto: { typeId: "annual", held },
    });

  it("add the Worker's Holidays to the named Type's Entitlement alone, beside its Allowance", () => {
    const [annual2026, lieu2026] = balances(2026);
    expect(annual2026).toMatchObject({
      entitlement: { allowance: 25, days: 28, floatingHolidays: 3 },
      left: 23.5,
    });
    expect(lieu2026!.entitlement).toEqual({ allowance: 0, days: 0 });
  });

  it("count them exactly, beside the pro-rated Allowance", () => {
    // 1 December to 31 December is 31 of 365 days: 25 × 31 / 365 = 2.12.
    expect(
      balances(2026, { startDate: "2026-12-01" })[0]!.entitlement,
    ).toMatchObject({ allowance: 25, days: 2.5 + 1, floatingHolidays: 1 });
  });

  it("count none in a Leave year with no Holidays held", () => {
    expect(balances(2027)[0]!.entitlement).toMatchObject({
      days: 25,
      floatingHolidays: 0,
    });
  });

  it("forecast the year's end with them", () => {
    expect(balances(2026, { today: "2026-10-01" })[0]!.yearEnd).toMatchObject({
      left: 23.5,
    });
  });
});

describe("A Worker's Balances at the Leave year's end", () => {
  // Today's Policy carries up to 5 days of Annual leave, for 3 months.
  const carrying = types.map((entry) =>
    entry.type.id === "annual"
      ? {
          ...entry,
          settings: {
            ...entry.settings,
            counting: {
              per: "leaveYear" as const,
              allowance: 25,
              carryOver: {
                tiers: [{ cap: 5, expiryMonths: 3 }] as const,
                deficitCarries: false,
                protectedBy: [],
              },
            },
          },
        }
      : entry,
  );
  const balances = (
    year: number,
    today: string,
    {
      carryOvers = [],
      leavingDate = null,
    }: { carryOvers?: CarryOver[]; leavingDate?: string | null } = {},
  ) =>
    balancesOf({
      leaveYear: { day: 1, month: 1 },
      types: carrying,
      year,
      startDate: "2020-03-01",
      leavingDate,
      days,
      today,
      carryOvers,
    });

  it("forecast it in the year's last three months, Requested Leave counted as used, by today's Policy", () => {
    const [annual2026, lieu2026] = balances(2026, "2026-10-01");
    expect(annual2026!.yearEnd).toEqual({
      lastDay: "2026-12-31",
      ended: false,
      left: 20.5,
      carried: 5,
      lapse: 15.5,
      deficitCarries: false,
      expiryDate: "2027-03-31",
    });
    // Nothing left and nothing over: nothing to forecast.
    expect(lieu2026!.yearEnd).toBeUndefined();
    expect(balances(2026, "2026-12-31")[0]!.yearEnd).toMatchObject({
      ended: false,
    });
  });

  it("forecast the days the year's protecting leave would newly protect, beyond the cap", () => {
    // Maternity leave protects Annual leave for 12 months: 10 of its
    // Working days in 2026, from leave for an Arrival, and 1 in 2025.
    const protecting = carrying.map((entry) =>
      entry.type.id === "annual" && entry.settings.counting.per === "leaveYear"
        ? {
            ...entry,
            settings: {
              ...entry.settings,
              counting: {
                ...entry.settings.counting,
                carryOver: {
                  ...entry.settings.counting.carryOver,
                  protectedBy: [{ typeId: "maternity", expiryMonths: 12 }],
                },
              },
            },
          }
        : entry,
    );
    const maternity = (date: string) => ({
      typeId: "maternity",
      state: "approved" as const,
      date,
      amount: 1,
      minutes: 480,
    });
    const [annual2026] = balancesOf({
      leaveYear: { day: 1, month: 1 },
      types: protecting,
      year: 2026,
      startDate: "2020-03-01",
      days,
      protectingDays: [
        maternity("2025-12-31"),
        ...[5, 6, 7, 8, 9, 12, 13, 14, 15, 16].map((day) =>
          maternity(`2026-10-${String(day).padStart(2, "0")}`),
        ),
      ],
      today: "2026-10-01",
    });

    // 20.5 left: 10 protected, then 5 carried by the cap.
    expect(annual2026!.yearEnd).toMatchObject({
      left: 20.5,
      protected: 10,
      carried: 5,
      lapse: 5.5,
    });
  });

  it("forecast nothing before the last three months, nor for next Leave year", () => {
    expect(balances(2026, "2026-09-30")[0]!.yearEnd).toBeUndefined();
    expect(balances(2027, "2026-10-01")[0]!.yearEnd).toBeUndefined();
  });

  it.each([
    ["2027-02-01", undefined],
    // Employed on none of its days, their cap is cut to nothing.
    ["2027-01-01", { left: 2, carried: 0, lapse: 2 }],
  ])(
    "for a Worker starting on %s with an Adjustment for this one, forecast only a Carry-over that will be made",
    (startDate, forecast) => {
      const [annual2026] = balancesOf({
        leaveYear: { day: 1, month: 1 },
        types: carrying,
        year: 2026,
        startDate,
        days: [],
        today: "2026-10-01",
        adjustments: [
          {
            id: "agreed",
            typeId: "annual",
            leaveYearStart: "2026-01-01",
            days: 2,
            reason: "Agreed before they start",
            madeAt: "2026-06-15T10:00:00.000Z",
            madeBy: { name: "Alice" },
          },
        ],
      });

      expect(annual2026!.entitlement.days).toBe(2);
      if (forecast) expect(annual2026!.yearEnd).toMatchObject(forecast);
      else expect(annual2026!.yearEnd).toBeUndefined();
    },
  );

  it("forecast nothing for a Worker leaving before the next Leave year", () => {
    expect(
      balances(2026, "2026-10-01", { leavingDate: "2026-12-30" })[0]!.yearEnd,
    ).toBeUndefined();
  });

  it("say, once the year has ended, what its stored Carry-over carried and lapsed", () => {
    const carried = { ...carryOver(5), leftOver: 7.5 };
    expect(
      balances(2025, "2026-01-01", { carryOvers: [carried] })[0]!.yearEnd,
    ).toMatchObject({ ended: true, left: 7.5, carried: 5, lapse: 2.5 });
    // Nothing was left: nothing to say.
    expect(
      balances(2025, "2026-01-01", { carryOvers: [carryOver(0)] })[0]!.yearEnd,
    ).toBeUndefined();
  });
});

describe("A Worker's Balances", () => {
  const balances = (leaveYear: { day: number; month: number }, year: number) =>
    balancesOf({
      leaveYear,
      types,
      year,
      startDate: "2020-03-01",
      days,
      today: "2026-06-15",
    });

  it("are one per Type that counts, of the Leave year's days taken, booked and awaiting a decision", () => {
    expect(balances({ day: 1, month: 1 }, 2026)).toEqual([
      {
        type: annual,
        unit: "days",
        year: 2026,
        bounds: { start: "2026-01-01", end: "2026-12-31" },
        entitlement: { allowance: 25, days: 25 },
        // Today is to come, so booked, with the end of December.
        taken: 2,
        booked: 1.5,
        awaiting: 1,
        left: 20.5,
      },
      {
        type: lieu,
        unit: "days",
        year: 2026,
        bounds: { start: "2026-01-01", end: "2026-12-31" },
        entitlement: { allowance: 0, days: 0 },
        taken: 0,
        booked: 0,
        awaiting: 0,
        left: 0,
      },
    ]);
  });

  it("count each day in the Leave year it falls in", () => {
    const [annual2027] = balances({ day: 1, month: 1 }, 2027);
    expect(annual2027).toMatchObject({
      year: 2027,
      taken: 0,
      booked: 0,
      awaiting: 1,
      left: 24,
    });
  });

  it("follow a moved Leave year start, each day counting in the year it now falls in", () => {
    const [before, after] = [2025, 2026].map(
      (year) => balances({ day: 1, month: 4 }, year)[0],
    );
    expect(before).toMatchObject({
      bounds: { start: "2025-04-01", end: "2026-03-31" },
      taken: 1,
      booked: 0,
      awaiting: 0,
    });
    expect(after).toMatchObject({
      bounds: { start: "2026-04-01", end: "2027-03-31" },
      taken: 1,
      booked: 1.5,
      awaiting: 2,
      left: 20.5,
    });
  });

  it("go below nothing", () => {
    const [annual2026] = balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year: 2026,
      startDate: "2026-12-01",
      days,
      today: "2026-06-15",
    });
    // 31 of 365 days: 25 × 31 / 365 = 2.12, so 2.5.
    expect(annual2026).toMatchObject({
      entitlement: { days: 2.5 },
      left: -2,
    });
  });

  it("are pro-rated to the Leaving date, and still count days standing after it", () => {
    const [annual2026] = balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year: 2026,
      startDate: "2020-03-01",
      leavingDate: "2026-01-31",
      days,
      today: "2026-06-15",
    });
    // 31 of 365 days: 25 × 31 / 365 = 2.12, so 2.5.
    expect(annual2026).toMatchObject({
      entitlement: { days: 2.5, proRated: { to: "2026-01-31" } },
      left: -2,
    });
  });
});

describe("Leave taken before it’s earned", () => {
  const monthly = (allowance = 25) => ({
    ...types[0],
    settings: {
      ...types[0].settings,
      counting: {
        ...types[0].settings.counting,
        allowance,
        accrual: "monthly" as const,
      },
    },
  });
  const year = {
    leaveYear: { day: 1, month: 1 },
    types: [monthly()],
    year: 2026,
    startDate: "2020-03-01",
    days: [],
    today: "2026-01-05",
  };
  const day = (date: string): StandingDay => ({
    typeId: annual.id,
    state: "approved",
    date,
    amount: 1,
    minutes: 480,
  });

  it("warns of the largest gap on a request’s own days, counting the month’s share on its last day", () => {
    const balances = balancesOf({
      ...year,
      days: [
        day("2026-02-02"),
        day("2026-02-03"),
        day("2026-02-04"),
        day("2026-02-05"),
        day("2026-06-08"),
      ],
    });
    // 5 days against 4.17 by Monday, then 6 against 6.25 by Tuesday.
    const request = [day("2026-03-30"), day("2026-03-31")];
    expect(
      leavesText(annual.name, leavesOf(balances, annual.id, request)),
    ).toEqual({
      leaves: [
        "Leaves 18 days of Annual leave in the Leave year to 31 Dec 2026.",
      ],
      warnings: [
        "That’s 0.83 days more Annual leave than will have been earned by 30 Mar.",
      ],
    });
    expect(
      leavesText(annual.name, leavesOf(balances, annual.id, request.slice(1)))
        .warnings,
    ).toEqual([]);
  });

  it("counts a request awaiting a decision once, warning of taking leave early before going over the Balance", () => {
    const request = ["2026-01-06", "2026-01-07"].map((date) => ({
      ...day(date),
      state: "requested" as const,
    }));
    const balances = balancesOf({
      ...year,
      types: [monthly(1)],
      days: request,
    });
    expect(
      leavesText(
        annual.name,
        leavesOf(balances, annual.id, request, { awaiting: true }),
      ),
    ).toEqual({
      leaves: [
        "Leaves Annual leave 1 day over in the Leave year to 31 Dec 2026.",
      ],
      warnings: [
        "That’s 2 days more Annual leave than will have been earned by 7 Jan.",
        "That’s 1 day more Annual leave than is left.",
      ],
    });
  });

  it("says the gap in hours to the minute", () => {
    // 100h 5m a year earns 8h 20m 25s a month: 9h by 1 Feb is 39m 35s more.
    const hours = monthly(6005);
    const [balance] = balancesOf({
      ...year,
      types: [
        {
          ...hours,
          settings: {
            ...hours.settings,
            counting: { ...hours.settings.counting, unit: "hours" as const },
          },
        },
      ],
    });
    const request = [
      { ...day("2026-01-31"), minutes: 270 },
      { ...day("2026-02-01"), minutes: 270 },
    ];
    expect(
      leavesText(annual.name, leavesOf([balance!], annual.id, request))
        .warnings,
    ).toEqual([
      "That’s 40m more Annual leave than will have been earned by 1 Feb.",
    ]);
  });

  it("lists each piece of Standing Time off beyond what will have been earned by its last day", () => {
    const piece = (
      firstDay: string,
      lastDay: string,
      state: StandingDay["state"],
    ) => ({ typeId: annual.id, firstDay, lastDay, state });
    const timeOff = [
      piece("2026-03-02", "2026-03-06", "approved"),
      piece("2026-07-06", "2026-07-17", "approved"),
      piece("2026-08-03", "2026-08-04", "requested"),
      piece("2026-10-01", "2026-10-01", "recorded"),
      { ...piece("2026-02-02", "2026-02-27", "recorded"), typeId: lieu.id },
    ];
    const weekdays = (from: number, to: number, month: string) =>
      Array.from({ length: to - from + 1 }, (_, index) =>
        String(from + index).padStart(2, "0"),
      )
        .map((date) => `2026-${month}-${date}`)
        .filter((date) => ![0, 6].includes(new Date(date).getUTCDay()));
    const [balance] = balancesOf({
      ...year,
      today: "2026-06-15",
      days: [
        ...weekdays(2, 6, "03").map(day),
        ...weekdays(6, 17, "07").map(day),
        ...weekdays(3, 4, "08").map((date) => ({
          ...day(date),
          state: "requested" as const,
        })),
        day("2026-10-01"),
      ],
    });
    // 5 by 6 Mar against 4.17; 15 by 17 Jul against 12.5; 17 by 4 Aug
    // against 14.58; 18 by 1 Oct against 18.75.
    expect(balanceRowsOf(balance!, "2026-06-15", timeOff).beyondEarned).toEqual(
      [
        {
          line: "2 Mar – 6 Mar (taken): 0.83 more than will have been earned by 6 Mar",
          awaiting: false,
        },
        {
          line: "6 Jul – 17 Jul (booked): 2.5 more than will have been earned by 17 Jul",
          awaiting: false,
        },
        {
          line: "3 Aug – 4 Aug (awaiting a decision): 2.42 more than will have been earned by 4 Aug",
          awaiting: true,
        },
      ],
    );
    const upfront = balancesOf({
      ...year,
      types: [types[0]],
      days: [day("2026-01-06")],
    });
    const closed = balancesOf({
      ...year,
      days: [day("2026-01-06")],
      today: "2027-01-01",
    });
    const early = [piece("2026-01-06", "2026-01-06", "approved")];
    for (const [other] of [upfront, closed]) {
      expect(balanceRowsOf(other!, "2026-06-15", early)).not.toHaveProperty(
        "beyondEarned",
      );
    }
  });

  it("gives no such warning for an upfront Type or a closed year", () => {
    const request = [day("2026-01-06"), day("2026-01-07")];
    const upfront = balancesOf({ ...year, types: [types[0]] });
    const closed = balancesOf({ ...year, today: "2027-01-01" });
    for (const balances of [upfront, closed]) {
      expect(
        leavesText(annual.name, leavesOf(balances, annual.id, request))
          .warnings,
      ).toEqual([]);
    }
  });
});

describe("What a request leaves", () => {
  const balances = [2026, 2027].flatMap((year) =>
    balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year,
      startDate: "2020-03-01",
      days,
      today: "2026-06-15",
    }),
  );

  it("is each Leave year's Balance less the days it counts there, in date order", () => {
    expect(
      leavesOf(balances, "annual", [
        { date: "2026-12-29", amount: 1, minutes: 480 },
        { date: "2027-01-05", amount: 0.5, minutes: 240 },
        { date: "2027-01-06", amount: 1, minutes: 480 },
      ]),
    ).toEqual([
      { year: 2026, bounds: balances[0]!.bounds, days: 1, left: 19.5, more: 0 },
      {
        year: 2027,
        bounds: balances[2]!.bounds,
        days: 1.5,
        left: 22.5,
        more: 0,
      },
    ]);
  });

  it("says how much more it is than what's left", () => {
    expect(
      leavesOf(balances, "lieu", [
        { date: "2026-12-29", amount: 1, minutes: 480 },
      ]),
    ).toEqual([
      { year: 2026, bounds: balances[1]!.bounds, days: 1, left: -1, more: 1 },
    ]);
  });

  it("is each Balance as it stands for a request already awaiting a decision in it", () => {
    // `lieu` has an Entitlement of 0: a Requested day already leaves 1 over.
    const awaiting = [2026].flatMap((year) =>
      balancesOf({
        leaveYear: { day: 1, month: 1 },
        types,
        year,
        startDate: "2020-03-01",
        days: [
          ...days,
          {
            typeId: "lieu",
            state: "requested",
            date: "2026-12-29",
            amount: 1,
            minutes: 480,
          },
        ],
        today: "2026-06-15",
      }),
    );

    expect(
      leavesOf(
        awaiting,
        "lieu",
        [{ date: "2026-12-29", amount: 1, minutes: 480 }],
        {
          awaiting: true,
        },
      ),
    ).toEqual([
      { year: 2026, bounds: awaiting[1]!.bounds, days: 1, left: -1, more: 1 },
    ]);
  });

  it("is nothing for a Type that doesn't count, or a Leave year without its Balance", () => {
    expect(
      leavesOf(balances, "sickness", [
        { date: "2026-12-29", amount: 1, minutes: 480 },
      ]),
    ).toEqual([]);
    expect(
      leavesOf(balances, "annual", [
        { date: "2028-01-04", amount: 1, minutes: 480 },
      ]),
    ).toEqual([]);
  });
});

describe("What a request leaves of carried days", () => {
  // 5 days carried, to use by 31 March 2026: 30 March uses 1 of them.
  const balances = [2026, 2027].flatMap((year) =>
    balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year,
      startDate: "2020-03-01",
      days,
      today: "2026-02-09",
      carryOvers: [carryOver(5, 25, 3)],
    }),
  );

  it("says what each pot goes from and to, carried days first", () => {
    expect(
      leavesOf(balances, "annual", [
        { date: "2026-03-02", amount: 1, minutes: 480 },
        { date: "2026-03-03", amount: 1, minutes: 480 },
      ])[0]!.pots,
    ).toEqual({
      carried: [
        {
          days: 2,
          from: 4,
          to: 2,
          expiryDate: "2026-03-31",
          afterExpiry: false,
          leftIn: bounds2025,
        },
      ],
      thisYears: { days: 0, from: 21.5, to: 21.5 },
    });
  });

  it("takes days after the expiry date from this year's", () => {
    expect(
      leavesOf(balances, "annual", [
        { date: "2026-03-31", amount: 1, minutes: 480 },
        { date: "2026-04-01", amount: 1, minutes: 480 },
      ])[0]!.pots,
    ).toEqual({
      carried: [
        {
          days: 1,
          from: 4,
          to: 3,
          expiryDate: "2026-03-31",
          afterExpiry: true,
          leftIn: bounds2025,
        },
      ],
      thisYears: { days: 1, from: 21.5, to: 20.5 },
    });
  });

  it("has no pots once the carried days have expired, or for a year without them", () => {
    const expired = balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year: 2026,
      startDate: "2020-03-01",
      days,
      today: "2026-06-15",
      carryOvers: [carryOver(5, 25, 3)],
    });
    expect(
      leavesOf(expired, "annual", [
        { date: "2026-07-01", amount: 1, minutes: 480 },
      ])[0],
    ).not.toHaveProperty("pots");
    expect(
      leavesOf(balances, "annual", [
        { date: "2027-01-05", amount: 1, minutes: 480 },
      ])[0],
    ).not.toHaveProperty("pots");
  });

  it("has no pots once every carried day is in use", () => {
    const inUse = balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year: 2026,
      startDate: "2020-03-01",
      days,
      today: "2026-02-09",
      carryOvers: [carryOver(1, 25, 3)],
    });
    expect(
      leavesOf(inUse, "annual", [
        { date: "2026-03-02", amount: 1, minutes: 480 },
      ])[0],
    ).not.toHaveProperty("pots");
  });

  it("has no pots for a request already awaiting a decision", () => {
    expect(
      leavesOf(
        balances,
        "annual",
        [{ date: "2026-12-30", amount: 1, minutes: 480 }],
        {
          awaiting: true,
        },
      )[0],
    ).not.toHaveProperty("pots");
  });
});

describe("The carried days a request awaiting a decision uses", () => {
  /** Annual leave's 2026 Balance with `standing` days, 5 carried to 31 March. */
  const deciding = (standing: readonly StandingDay[], today = "2026-02-09") =>
    balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year: 2026,
      startDate: "2020-03-01",
      days: standing,
      today,
      carryOvers: [carryOver(5, 25, 3)],
    });
  const request = [
    { date: "2026-03-02", amount: 1, minutes: 480 },
    { date: "2026-03-03", amount: 1, minutes: 480 },
  ];
  const requested = request.map(({ date, amount }) => ({
    typeId: "annual",
    state: "requested" as const,
    date,
    amount,
    minutes: amount * 480,
  }));
  const approved = (date: string): StandingDay => ({
    typeId: "annual",
    state: "approved",
    date,
    amount: 1,
    minutes: 480,
  });

  it("says how many it uses that would otherwise lapse", () => {
    const standing = [...requested, approved("2026-03-20")];
    expect(
      carriedUsedText(
        deciding(standing),
        "annual",
        request,
        standing,
        "2026-02-09",
      ),
    ).toEqual([
      "Uses 2 days carried from 2025, which lapse after 31 Mar 2026.",
    ]);
  });

  it("says only those that would otherwise lapse, when other Time off uses some", () => {
    const standing = [
      ...requested,
      ...["2026-03-16", "2026-03-17", "2026-03-18", "2026-03-19"].map(approved),
    ];
    expect(
      carriedUsedText(
        deciding(standing),
        "annual",
        request,
        standing,
        "2026-02-09",
      ),
    ).toEqual(["Uses 1 day carried from 2025, which lapse after 31 Mar 2026."]);
  });

  it("says nothing when other Time off would use every carried day without it, or they've expired", () => {
    const standing = [
      ...requested,
      ...[
        "2026-03-16",
        "2026-03-17",
        "2026-03-18",
        "2026-03-19",
        "2026-03-20",
      ].map(approved),
    ];
    expect(
      carriedUsedText(
        deciding(standing),
        "annual",
        request,
        standing,
        "2026-02-09",
      ),
    ).toEqual([]);
    expect(
      carriedUsedText(
        deciding(requested, "2026-06-15"),
        "annual",
        request,
        requested,
        "2026-06-15",
      ),
    ).toEqual([]);
  });
});

describe("A Balance in words", () => {
  it("says days left, or days over below nothing", () => {
    expect(leftText(20.5, "days")).toBe("20.5 days left");
    expect(leftText(1, "days")).toBe("1 day left");
    expect(leftText(0, "days")).toBe("0 days left");
    expect(leftText(-2, "days")).toBe("2 days over");
    expect(leftText(-0.5, "days")).toBe("0.5 days over");
  });
});

describe("How an Entitlement is made up", () => {
  it("says the Allowance a Leave year", () => {
    expect(
      madeUpText(
        "Annual leave",
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: { startDate: "2020-03-01" },
        }),
        "days",
      ),
    ).toEqual(["The Policy gives 25 days of Annual leave a Leave year."]);
    expect(
      madeUpText(
        "Time off in lieu",
        entitlementOf({
          allowance: 0,
          bounds: year2026,
          employment: { startDate: "2026-04-13" },
        }),
        "days",
      ),
    ).toEqual(["The Policy gives no Time off in lieu a Leave year."]);
  });

  it("says how many Floating Holidays it has", () => {
    expect(
      madeUpText(
        "Annual leave",
        {
          allowance: 25,
          days: 33,
          floatingHolidays: 8,
        },
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "Holidays float: 8 fall on a Working day this Leave year, adding 8 days.",
    ]);
    expect(
      madeUpText(
        "Annual leave",
        {
          allowance: 25,
          days: 19.5,
          floatingHolidays: 1,
          proRated: {
            from: { day: "2026-04-13", reason: "startDate" },
            days: 263,
            of: 365,
          },
        },
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The Start date, 13 Apr 2026, leaves 263 of the Leave year’s 365 days, so it’s pro-rated to 18.5 days, rounded up to the nearest half day.",
      "Holidays float: 1 falls on a Working day while employed this Leave year, adding 1 day.",
    ]);
    expect(
      madeUpText(
        "Annual leave",
        {
          allowance: 25,
          days: 25,
          floatingHolidays: 0,
        },
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "Holidays float, but none falls on a Working day this Leave year.",
    ]);
  });

  it("says how Working patterns pro-rate it, period by period", () => {
    const pattern = {
      id: "p1",
      from: "2026-07-01",
      weeks: 1,
      minutes: [480, 480, 480, 0, 0, 0, 0],
    };
    const fullTimeWeek = { days: 5, minutes: 2400 };
    expect(
      madeUpText(
        "Annual leave",
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: { startDate: "2020-03-01" },
          proRateBy: { patterns: [pattern], fullTimeWeek },
        }),
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "Pro-rated by Working pattern against the Full-time week, at 100% from 1 Jan 2026 and 60% from 1 Jul 2026, it comes to 20 days, rounded up once to the nearest half day.",
    ]);
    expect(
      madeUpText(
        "Annual leave",
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: { startDate: "2026-07-01" },
          proRateBy: { patterns: [pattern], fullTimeWeek },
        }),
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "Pro-rated by Working pattern against the Full-time week, at 60% from the Start date, 1 Jul 2026, it comes to 8 days, rounded up once to the nearest half day.",
    ]);
  });

  it("says what pro-rating comes to, and why", () => {
    expect(
      madeUpText(
        "Annual leave",
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: { startDate: "2026-04-13" },
        }),
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The Start date, 13 Apr 2026, leaves 263 of the Leave year’s 365 days, so it’s pro-rated to 18.5 days, rounded up to the nearest half day.",
    ]);
  });

  it("lists each Adjustment with its days, reason, who and when", () => {
    expect(
      madeUpText(
        "Annual leave",
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: { startDate: "2020-03-01" },
          adjustments: [
            adjustment(3, "2026-01-01"),
            adjustment(-0.5, "2026-01-01", "Booked in error"),
          ],
        }),
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "Alice added 3 days on 2 Mar 2026: “Carried over from last year”.",
      "Alice took away 0.5 days on 2 Mar 2026: “Booked in error”.",
    ]);
  });

  it("says what the Leaving date pro-rates it to, alone or with the Start date", () => {
    expect(
      madeUpText(
        "Annual leave",
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: {
            startDate: "2020-03-01",
            leavingDate: "2026-03-31",
          },
        }),
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The Leaving date, 31 Mar 2026, leaves 90 of the Leave year’s 365 days, so it’s pro-rated to 6.5 days, rounded up to the nearest half day.",
    ]);
    expect(
      madeUpText(
        "Annual leave",
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: {
            startDate: "2026-04-13",
            leavingDate: "2026-08-31",
          },
        }),
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The Start date, 13 Apr 2026, and the Leaving date, 31 Aug 2026, leave 141 of the Leave year’s 365 days, so it’s pro-rated to 10 days, rounded up to the nearest half day.",
    ]);
  });

  it("says there's none of a Leave year that starts after the Leaving date", () => {
    expect(
      madeUpText(
        "Annual leave",
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: {
            startDate: "2020-03-01",
            leavingDate: "2025-12-31",
          },
        }),
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The Leaving date, 31 Dec 2025, is before this Leave year, so there’s none of it.",
    ]);
  });

  it("says there's none of a Leave year that ended before the Start date", () => {
    expect(
      madeUpText(
        "Annual leave",
        entitlementOf({
          allowance: 25,
          bounds: year2026,
          employment: { startDate: "2027-02-01" },
        }),
        "days",
      ),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The Start date, 1 Feb 2027, is after this Leave year, so there’s none of it.",
    ]);
  });
});

describe("What a request leaves, in words", () => {
  const bounds2026 = yearFrom({ day: 1, month: 1 }, 2026).bounds;
  const bounds2027 = yearFrom({ day: 1, month: 1 }, 2027).bounds;

  it("says what it leaves of one Leave year, and when that ends", () => {
    expect(
      leavesText("Annual leave", [
        { year: 2026, bounds: bounds2026, days: 5, left: 15.5, more: 0 },
      ]),
    ).toEqual({
      leaves: [
        "Leaves 15.5 days of Annual leave in the Leave year to 31 Dec 2026.",
      ],
      warnings: [],
    });
  });

  it("says each pot's from and to, and warns that carried days will still lapse", () => {
    expect(
      leavesText("Annual leave", [
        {
          year: 2026,
          bounds: bounds2026,
          days: 2,
          left: 23.5,
          more: 0,
          pots: {
            carried: [
              {
                days: 2,
                from: 3,
                to: 1,
                expiryDate: "2026-03-31",
                afterExpiry: false,
                leftIn: bounds2025,
              },
            ],
            thisYears: { days: 0, from: 20, to: 20 },
          },
        },
      ]),
    ).toEqual({
      leaves: [
        "In the Leave year to 31 Dec 2026: 2 carried from 2025 (use by 31 Mar): 3 → 1 left",
        "0 from this year’s: 20 → 20 left",
      ],
      warnings: ["1 day carried from 2025 will lapse after 31 Mar 2026."],
    });
  });

  it("warns that days after the expiry date can't come from carried over", () => {
    expect(
      leavesText("Annual leave", [
        {
          year: 2026,
          bounds: bounds2026,
          days: 3,
          left: 17,
          more: 0,
          pots: {
            carried: [
              {
                days: 0,
                from: 3,
                to: 3,
                expiryDate: "2026-03-31",
                afterExpiry: true,
                leftIn: bounds2025,
              },
            ],
            thisYears: { days: 3, from: 1, to: -2 },
          },
        },
      ]).warnings,
    ).toEqual([
      "Days after 31 Mar can’t come from those carried from 2025: 3 days carried from 2025 will lapse after 31 Mar 2026.",
    ]);
  });

  it("says nothing will lapse of carried days that are all used, or never expire", () => {
    const text = leavesText("Annual leave", [
      {
        year: 2026,
        bounds: bounds2026,
        days: 5,
        left: 22,
        more: 0,
        pots: {
          carried: [
            {
              days: 2,
              from: 2,
              to: 0,
              expiryDate: "2026-03-31",
              afterExpiry: false,
              leftIn: bounds2025,
            },
            {
              days: 3,
              from: 4,
              to: 1,
              expiryDate: null,
              afterExpiry: false,
              leftIn: bounds2025,
            },
          ],
          thisYears: { days: 0, from: 21, to: 21 },
        },
      },
    ]);
    expect(text).toEqual({
      leaves: [
        "In the Leave year to 31 Dec 2026: 2 carried from 2025 (use by 31 Mar): 2 → 0 left",
        "3 carried from 2025 (never expire): 4 → 1 left",
        "0 from this year’s: 21 → 21 left",
      ],
      warnings: [],
    });
  });

  it("keeps the sentence for a Leave year without carried days, the breakdown for the year with them", () => {
    expect(
      leavesText("Annual leave", [
        {
          year: 2026,
          bounds: bounds2026,
          days: 1,
          left: 23,
          more: 0,
          pots: {
            carried: [
              {
                days: 1,
                from: 4,
                to: 3,
                expiryDate: null,
                afterExpiry: false,
                leftIn: bounds2025,
              },
            ],
            thisYears: { days: 0, from: 20, to: 20 },
          },
        },
        { year: 2027, bounds: bounds2027, days: 2, left: 23, more: 0 },
      ]).leaves,
    ).toEqual([
      "In the Leave year to 31 Dec 2026: 1 carried from 2025 (never expire): 4 → 3 left",
      "0 from this year’s: 20 → 20 left",
      "Leaves 23 days of Annual leave in the Leave year to 31 Dec 2027.",
    ]);
  });

  it("says a pot overdrawn is over", () => {
    expect(
      leavesText("Annual leave", [
        {
          year: 2026,
          bounds: bounds2026,
          days: 4,
          left: -1,
          more: 1,
          pots: {
            carried: [
              {
                days: 1,
                from: 1,
                to: 0,
                expiryDate: null,
                afterExpiry: false,
                leftIn: bounds2025,
              },
            ],
            thisYears: { days: 3, from: 2, to: -1 },
          },
        },
      ]),
    ).toEqual({
      leaves: [
        "In the Leave year to 31 Dec 2026: 1 carried from 2025 (never expire): 1 → 0 left",
        "3 from this year’s: 2 → 1 over",
      ],
      warnings: ["That’s 1 day more Annual leave than is left."],
    });
  });

  it("warns, per Leave year when it crosses one, of more than is left", () => {
    expect(
      leavesText("Annual leave", [
        { year: 2026, bounds: bounds2026, days: 2, left: -1.5, more: 1.5 },
        { year: 2027, bounds: bounds2027, days: 3, left: 22, more: 0 },
      ]),
    ).toEqual({
      leaves: [
        "Leaves Annual leave 1.5 days over in the Leave year to 31 Dec 2026.",
        "Leaves 22 days of Annual leave in the Leave year to 31 Dec 2027.",
      ],
      warnings: [
        "That’s 1.5 days more Annual leave than is left in the Leave year to 31 Dec 2026.",
      ],
    });
  });

  it("says days carried from a named Leave year without a second “from”", () => {
    const carried = {
      days: 2,
      from: 6.5,
      to: 4.5,
      expiryDate: "2026-03-31",
      afterExpiry: false,
      leftIn: { start: "2025-07-15", end: "2025-12-31" },
    };
    expect(
      leavesText("Annual leave", [
        {
          year: 2026,
          bounds: bounds2026,
          days: 2,
          left: 24.5,
          more: 0,
          pots: {
            carried: [carried, { ...carried, protectedBy: "Sickness" }],
            thisYears: { days: 0, from: 20, to: 20 },
          },
        },
      ]).leaves.slice(0, 2),
    ).toEqual([
      "In the Leave year to 31 Dec 2026: 2 carried from the year to 31 Dec 2025 (use by 31 Mar): 6.5 → 4.5 left",
      "2 from protected by Sickness, from the year to 31 Dec 2025 (use by 31 Mar): 6.5 → 4.5 left",
    ]);
  });

  describe("in a Leave year that gives nothing yet", () => {
    const partYear = {
      year: 2026,
      bounds: { start: "2026-04-01", end: "2027-03-31" },
      days: 2,
      left: -2,
      more: 2,
    };
    const from = "2027-04-01";
    const said = (
      noneYet: NoneYet,
      more: Partial<Leaves> = {},
      to?: { forApprover: boolean },
    ) =>
      leavesText("Annual leave", [{ ...partYear, ...more, noneYet }], to)
        .leaves;

    it("says when the first days are theirs and how many, and still warns", () => {
      expect(
        leavesText("Annual leave", [
          { ...partYear, noneYet: { from, days: 10 } },
        ]),
      ).toEqual({
        leaves: ["No Annual leave until 1 Apr 2027, when 10 days are yours."],
        warnings: ["That’s 2 days more Annual leave than is left."],
      });
    });

    it("says it to an Approver, of one day, and in hours", () => {
      expect(said({ from, days: 1 }, {}, { forApprover: true })).toEqual([
        "No Annual leave until 1 Apr 2027, when 1 day is theirs.",
      ]);
      expect(said({ from, days: 4800 }, { unit: "hours" })).toEqual([
        "No Annual leave until 1 Apr 2027, when 80h are yours.",
      ]);
    });

    it("never says days earned monthly are all theirs that day", () => {
      expect(said({ from, days: 12, earnedMonthly: true })).toEqual([
        "No Annual leave until 1 Apr 2027, when 12 days start to be earned month by month.",
      ]);
    });

    it("gives no figure resting on a Step after the next", () => {
      expect(said({ from, days: 12, amountUntold: true })).toEqual([
        "No Annual leave until 1 Apr 2027.",
      ]);
      expect(noneYetText({ from, days: 12, amountUntold: true }, "days")).toBe(
        "from 1 Apr 2027",
      );
    });
  });

  describe("across Leave years, in a table", () => {
    it("has a row for each, that adds up, with a Step still to come under what it has", () => {
      expect(
        leavesTableOf("Annual leave", [
          { year: 2026, bounds: bounds2026, days: 3, left: -1.5, more: 1.5 },
          {
            year: 2027,
            bounds: bounds2027,
            days: 2,
            left: 28,
            more: 0,
            stepToCome: {
              months: 60,
              allowance: 30,
              reachedOn: "2027-07-01",
              proRated: false,
            },
          },
        ]),
      ).toEqual({
        rows: [
          {
            leaveYear: "1 Jan 2026 – 31 Dec 2026",
            has: "1.5 days",
            takes: "3 days",
            leaves: "1.5 days over",
            over: true,
          },
          {
            leaveYear: "1 Jan 2027 – 31 Dec 2027",
            has: "30 days",
            stepToCome: "5 years on 1 Jul 2027",
            takes: "2 days",
            leaves: "28 days",
            over: false,
          },
        ],
        beneath: [],
      });
    });

    it("says each figure in hours for a Type counted in them", () => {
      expect(
        leavesTableOf("Annual leave", [
          {
            year: 2026,
            bounds: bounds2026,
            unit: "hours",
            days: 960,
            left: -90,
            more: 90,
          },
          {
            year: 2027,
            bounds: bounds2027,
            unit: "hours",
            days: 480,
            left: 8550,
            more: 0,
          },
        ]).rows,
      ).toMatchObject([
        { has: "14h 30m", takes: "16h", leaves: "1h 30m over", over: true },
        { has: "150h 30m", takes: "8h", leaves: "142h 30m", over: false },
      ]);
    });

    it("says beneath it when the first days are theirs, and which days carried over it takes", () => {
      expect(
        leavesTableOf(
          "Annual leave",
          [
            {
              year: 2026,
              bounds: bounds2026,
              days: 2,
              left: -2,
              more: 2,
              noneYet: { from: "2027-01-01", days: 10 },
            },
            {
              year: 2027,
              bounds: bounds2027,
              days: 1,
              left: 12,
              more: 0,
              pots: {
                carried: [
                  {
                    days: 1,
                    from: 3,
                    to: 2,
                    expiryDate: "2027-03-31",
                    afterExpiry: false,
                    leftIn: bounds2025,
                  },
                ],
                thisYears: { days: 0, from: 10, to: 10 },
              },
            },
          ],
          { forApprover: true },
        ),
      ).toMatchObject({
        rows: [
          { has: "None yet", takes: "2 days", leaves: "2 days over" },
          { has: "13 days", takes: "1 day", leaves: "12 days" },
        ],
        beneath: [
          "No Annual leave until 1 Jan 2027, when 10 days are theirs.",
          "In the Leave year to 31 Dec 2027: 1 carried from 2025 (use by 31 Mar): 3 → 2 left",
          "0 from this year’s: 10 → 10 left",
        ],
      });
    });
  });
});

describe("A Leave year's end in words", () => {
  const forecast = (figures: Partial<YearEnd>): YearEnd => ({
    lastDay: "2026-12-31",
    ended: false,
    left: 7.5,
    carried: 5,
    lapse: 2.5,
    deficitCarries: false,
    expiryDate: "2027-03-31",
    ...figures,
  });

  it("forecasts what will carry over and lapse, and until when carried days are usable, as the Policy stands", () => {
    expect(yearEndText(forecast({}), "days")).toEqual({
      when: "On 31 Dec:",
      what: "5 days will carry over · 2.5 days will lapse",
      detail: "usable to 31 Mar, as the Policy stands",
    });
    expect(
      yearEndText(forecast({ left: 3, carried: 3, lapse: 0 }), "days"),
    ).toEqual({
      when: "On 31 Dec:",
      what: "3 days will carry over",
      detail: "usable to 31 Mar, as the Policy stands",
    });
    expect(
      yearEndText(
        forecast({ left: 1, carried: 1, lapse: 0, expiryDate: null }),
        "days",
      ),
    ).toMatchObject({
      what: "1 day will carry over",
      detail: "never expiring, as the Policy stands",
    });
  });

  it("forecasts that nothing carries over where the Policy carries nothing", () => {
    expect(
      yearEndText(
        forecast({ carried: 0, lapse: 7.5, expiryDate: null }),
        "days",
      ),
    ).toEqual({
      when: "On 31 Dec:",
      what: "nothing will carry over · 7.5 days will lapse",
      detail: "as the Policy stands",
    });
  });

  it("forecasts a deficit in one sentence: carried into next year, or written off", () => {
    const over = { left: -2, lapse: 0, expiryDate: null };
    expect(
      yearEndText(
        forecast({ ...over, carried: -2, deficitCarries: true }),
        "days",
      ),
    ).toEqual({
      when: "On 31 Dec:",
      what: "2 days over will carry into next year",
      detail: "as the Policy stands",
    });
    expect(yearEndText(forecast({ ...over, carried: 0 }), "days")).toEqual({
      when: "On 31 Dec:",
      what: "2 days over will be written off",
      detail: "as the Policy stands",
    });
  });

  it("says, once the year has ended, what carried over and lapsed", () => {
    const ended = (figures: Partial<YearEnd>) =>
      yearEndText(forecast({ ended: true, ...figures }), "days");
    expect(ended({})).toEqual({
      when: "When the year ended:",
      what: "5 days carried over · 2.5 days lapsed",
    });
    expect(ended({ carried: 0, lapse: 7.5, expiryDate: null })).toEqual({
      when: "When the year ended:",
      what: "nothing carried over · 7.5 days lapsed",
    });
    expect(
      ended({ left: -2, carried: -2, lapse: 0, deficitCarries: true }),
    ).toEqual({
      when: "When the year ended:",
      what: "2 days over carried into the next",
    });
    expect(ended({ left: -2, carried: 0, lapse: 0 })).toEqual({
      when: "When the year ended:",
      what: "2 days over were written off",
    });
  });
});

describe("An Entitlement with Protected days", () => {
  // 5 carried for 3 months, 3 kept for Sickness passing through to 30
  // June, and 20 newly kept for Maternity leave to 31 December 2027.
  const withParts: CarryOver = {
    ...carryOver(5, 25, 3),
    leftOver: 28,
    parts: [
      {
        protectorTypeId: "sickness",
        protectorName: "Sickness",
        passing: true,
        expiryMonths: 18,
        useBy: "2026-06-30",
        days: 3,
        remindedAt: null,
      },
      {
        protectorTypeId: "maternity",
        protectorName: "Maternity leave",
        passing: false,
        expiryMonths: 24,
        useBy: "2027-12-31",
        covered: 40,
        coveredInWeeks: 40,
        days: 20,
        remindedAt: null,
      },
    ],
  };
  const entitlement = (today: string) =>
    entitlementOf({
      allowance: 25,
      bounds: year2026,
      employment: { startDate: "2020-03-01" },
      carryOvers: [withParts],
      use: {
        days: [
          {
            typeId: "annual",
            state: "approved",
            date: "2026-01-19",
            amount: 1,
            minutes: 480,
          },
        ],
        today,
      },
    });

  it("adds each part to the sum, and takes off what lapsed of them", () => {
    expect(sumText(entitlement("2026-02-09"), "days")).toBe(
      "25 +5 carried from 2025 +3 carried from 2025 and protected +20 carried from 2025 and protected",
    );
    expect(sumText(entitlement("2026-07-01"), "days")).toBe(
      "25 +5 carried from 2025 +3 carried from 2025 and protected +20 carried from 2025 and protected −7 lapsed",
    );
  });

  it("says how each part is made up and used, in sentences", () => {
    expect(
      madeUpText("Annual leave", entitlement("2026-02-09"), "days"),
    ).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "5 days carried over from the Leave year to 31 Dec 2025: all that was left beside the Protected days.",
      "Carried-over days are used first, until 31 Mar 2026. Time off up to then uses 1 day of them, so 4 days will lapse unless more is taken by then.",
      "3 days protected by Sickness, from 2025, passed through the Leave year to 31 Dec 2025.",
      "They’re used before this year’s own, until 30 Jun 2026: 3 days will lapse unless taken by then.",
      "20 days protected by Maternity leave from the Leave year to 31 Dec 2025.",
      "They’re used after this year’s own, and what’s left of them carries over, to use by 31 Dec 2027.",
    ]);
  });
});

describe("What a request leaves of Protected days", () => {
  // 5 carried to 31 March, 3 kept for Sickness passing through to 30
  // June, and 20 kept for Maternity leave to 31 December 2027. Standing
  // Time off in 2026 uses 1 of the 5 by 31 March, 1.5 of the 3 by 30
  // June, and the rest of it comes from this year's own 25, leaving 23.
  const protectedCarryOver: CarryOver = {
    ...carryOver(5, 25, 3),
    leftOver: 28,
    parts: [
      {
        protectorTypeId: "sickness",
        protectorName: "Sickness",
        passing: true,
        expiryMonths: 18,
        useBy: "2026-06-30",
        days: 3,
        remindedAt: null,
      },
      {
        protectorTypeId: "maternity",
        protectorName: "Maternity leave",
        passing: false,
        expiryMonths: 24,
        useBy: "2027-12-31",
        covered: 40,
        coveredInWeeks: 0,
        days: 20,
        remindedAt: null,
      },
    ],
  };
  const balancesWith = (standing: readonly StandingDay[] = days) =>
    balancesOf({
      leaveYear: { day: 1, month: 1 },
      types,
      year: 2026,
      startDate: "2020-03-01",
      days: standing,
      today: "2026-02-09",
      carryOvers: [protectedCarryOver],
    });

  it("takes from the days soonest to lapse, each up to its date, then this year's, then Protected days that outlast it", () => {
    expect(
      leavesOf(balancesWith(), "annual", [
        { date: "2026-05-04", amount: 1, minutes: 480 },
        { date: "2026-05-05", amount: 1, minutes: 480 },
      ])[0]!.pots,
    ).toEqual({
      carried: [
        {
          days: 0,
          from: 4,
          to: 4,
          expiryDate: "2026-03-31",
          afterExpiry: true,
          leftIn: bounds2025,
        },
        {
          days: 1.5,
          from: 1.5,
          to: 0,
          expiryDate: "2026-06-30",
          afterExpiry: false,
          protectedBy: "Sickness",
          leftIn: bounds2025,
        },
      ],
      thisYears: { days: 0.5, from: 23, to: 22.5 },
    });
    expect(
      leavesOf(balancesWith(), "annual", [
        { date: "2026-07-01", amount: 25, minutes: 12000 },
      ])[0]!.pots,
    ).toMatchObject({
      thisYears: { days: 23, from: 23, to: 0 },
      outlasting: [
        {
          days: 2,
          from: 20,
          to: 18,
          expiryDate: "2027-12-31",
          afterExpiry: false,
          protectedBy: "Maternity leave",
          leftIn: bounds2025,
        },
      ],
    });
  });

  it("says each part's pot, and warns of those that will lapse", () => {
    const [leaves] = leavesOf(balancesWith(), "annual", [
      { date: "2026-03-02", amount: 1, minutes: 480 },
      { date: "2026-07-01", amount: 24, minutes: 11520 },
    ]);
    expect(leavesText("Annual leave", [leaves!])).toEqual({
      leaves: [
        "In the Leave year to 31 Dec 2026: 1 carried from 2025 (use by 31 Mar): 4 → 3 left",
        "0 from protected by Sickness, from 2025 (use by 30 Jun): 1.5 → 1.5 left",
        "23 from this year’s: 23 → 0 left",
        "1 from protected by Maternity leave, from 2025 (use by 31 Dec 2027): 20 → 19 left",
      ],
      warnings: [
        "Days after 31 Mar can’t come from those carried from 2025: 3 days carried from 2025 will lapse after 31 Mar 2026.",
        "Days after 30 Jun can’t come from those protected by Sickness, from 2025: 1.5 days protected by Sickness, from 2025, will lapse after 30 Jun 2026.",
      ],
    });
  });

  it("tells an Approver the Protected days a request uses that would otherwise lapse", () => {
    const request = [
      { date: "2026-05-04", amount: 1, minutes: 480 },
      { date: "2026-05-05", amount: 1, minutes: 480 },
    ];
    const standing: StandingDay[] = [
      ...days,
      ...request.map(({ date, amount }) => ({
        typeId: "annual",
        state: "requested" as const,
        date,
        amount,
        minutes: amount * 480,
      })),
    ];
    expect(
      carriedUsedText(
        balancesWith(standing),
        "annual",
        request,
        standing,
        "2026-02-09",
      ),
    ).toEqual([
      "Uses 1.5 days protected by Sickness, from 2025, which lapse after 30 Jun 2026.",
    ]);
  });
});

describe("The carried days a request uses, in hours", () => {
  // 100h of Annual leave in hours, 5h carried in hours to 31 March 2026.
  const inHours = [
    {
      type: annual,
      settings: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 6000,
          carryOver: noCarryOver,
        },
      },
    },
  ] as const;
  const carried: CarryOver = {
    ...carryOver(300, 6000, 3),
    unit: "hours",
    rule: {
      tiers: [{ cap: 300, expiryMonths: 3 }],
      deficitCarries: true,
      protectedBy: [],
    },
  };
  const request = [
    { date: "2026-03-02", amount: 1, minutes: 450 },
    { date: "2026-03-03", amount: 0.5, minutes: 225 },
  ];
  const balance = (standing: readonly StandingDay[]) =>
    balancesOf({
      leaveYear: { day: 1, month: 1 },
      types: inHours,
      year: 2026,
      startDate: "2020-03-01",
      days: standing,
      today: "2026-02-09",
      carryOvers: [carried],
    });

  it("words each pot it takes from, and what will lapse, in hours", () => {
    expect(
      leavesText("Annual leave", leavesOf(balance([]), "annual", request)),
    ).toEqual({
      leaves: [
        "In the Leave year to 31 Dec 2026: 5h carried from 2025 (use by 31 Mar): 5h → 0h left",
        "6h 15m from this year’s: 100h → 93h 45m left",
      ],
      warnings: [],
    });
    expect(
      leavesText(
        "Annual leave",
        leavesOf(balance([]), "annual", request.slice(1)),
      ).warnings,
    ).toEqual(["1h 15m carried from 2025 will lapse after 31 Mar 2026."]);
  });

  it("says how much of what would lapse an Approver's decision uses, in hours", () => {
    const standing = request.map(({ date, amount, minutes }): StandingDay => ({
      typeId: "annual",
      state: "requested",
      date,
      amount,
      minutes,
    }));
    expect(
      carriedUsedText(
        balance(standing),
        "annual",
        request,
        standing,
        "2026-02-09",
      ),
    ).toEqual(["Uses 5h carried from 2025, which lapse after 31 Mar 2026."]);
  });
});

describe("A Balance in hours, in words", () => {
  const carried: CarryOver = {
    ...carryOver(300, 6000, 3),
    unit: "hours",
    rule: {
      tiers: [{ cap: 300, expiryMonths: 3 }],
      deficitCarries: false,
      protectedBy: [],
    },
    leftOver: 450,
  };

  it("says what carried over and an Adjustment made, in hours", () => {
    const made: Adjustment = {
      ...adjustment(90, "2026-01-01"),
      unit: "hours",
    };
    const entitlement = entitlementOf({
      allowance: 6000,
      bounds: year2026,
      employment: { startDate: "2020-03-01" },
      adjustments: [made],
      carryOvers: [carried],
      unit: "hours",
    });
    expect(madeUpText("Annual leave", entitlement, "hours")).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^5h carried over from the Leave year to/),
        expect.stringMatching(/ added 1h 30m on /),
      ]),
    );
    expect(sumText(entitlement, "hours")).toBe(
      "100h +5h carried from 2025 +1h 30m",
    );
  });

  it("says what the year's end carries over and lapses, in hours", () => {
    expect(
      yearEndText(
        {
          lastDay: "2026-12-31",
          ended: false,
          left: 450,
          carried: 300,
          lapse: 150,
          deficitCarries: false,
          expiryDate: "2027-03-31",
        },
        "hours",
      ).what,
    ).toBe("5h will carry over · 2h 30m will lapse");
  });
});
