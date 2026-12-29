// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  balancesOf,
  type Balance,
  entitlementOf,
  type StandingDay,
} from "./balances.ts";
import { leavesOf } from "./leaves.ts";
import { cutDownYearText, madeUpText } from "./entitlement-text.ts";
import { yearEndText } from "./balance-text.ts";
import type { CarryOver } from "./carry-overs.ts";
import { ruleEnding } from "./carry-overs.ts";
import { carryOverEntryText } from "./carry-overs-explained.ts";
import type { HeldHolidays } from "./floating-holidays.ts";
import { leaveYearsOf } from "./leave-year.ts";
import type { CarryOverRule } from "./policies.ts";
import { cardRequirementsOf, requirementsOf } from "./requirements.ts";
import type { Requirement } from "./scheduling.ts";
import type { WorkingCalendar } from "./working-days.ts";

// A cut-down Leave year (ADR 0106): it counts only from the day after the
// last closed one, and that first day is treated as a Start date partway
// through its twelve months is.

/** 1 April 2026's, cut down after a closed 2026. */
const april = {
  bounds: { start: "2027-01-01", end: "2027-03-31" },
  cutFrom: { start: "2026-04-01", end: "2027-03-31" },
};
/** ADR 0106's: 1 March 2026's, cut down after a closed 2026. */
const march = {
  bounds: { start: "2027-01-01", end: "2027-02-28" },
  cutFrom: { start: "2026-03-01", end: "2027-02-28" },
};
const started = { startDate: "2025-03-01" };

describe("A cut-down Leave year's Entitlement", () => {
  it("is its days' share of the twelve months it was cut from, saying why", () => {
    const entitlement = entitlementOf({
      allowance: 25,
      ...march,
      employment: started,
    });
    expect(entitlement).toEqual({
      allowance: 25,
      days: 4.5,
      proRated: {
        from: { day: "2027-01-01", reason: "cutDown" },
        days: 59,
        of: 365,
      },
    });
    expect(madeUpText("Annual leave", entitlement, "days")).toEqual([
      "The Policy gives 25 days of Annual leave a Leave year.",
      "The day after the last Leave year that had ended, 1 Jan 2027, leaves 59 of the Leave year’s 365 days, so it’s pro-rated to 4.5 days, rounded up to the nearest half day.",
    ]);
    expect(cutDownYearText("2027-01-01", false)).toBe(
      "When the start of your Leave year moved, this Leave year was cut down to start the day after the last one that had ended, 1 Jan 2027. That leaves part of the Allowance.",
    );
    expect(cutDownYearText("2027-01-01", true)).toMatch(
      /^When the start of their Leave year moved, /,
    );
  });

  it("is cut further by a Start date or a Leaving date inside it", () => {
    // 1 February to 31 March is 59 days; 1 January to 31 January, 31.
    expect(
      entitlementOf({
        allowance: 25,
        ...april,
        employment: { startDate: "2027-02-01" },
      }),
    ).toMatchObject({
      days: 4.5,
      proRated: {
        from: { day: "2027-02-01", reason: "startDate" },
        days: 59,
        of: 365,
      },
    });
    expect(
      entitlementOf({
        allowance: 25,
        ...april,
        employment: { ...started, leavingDate: "2027-01-31" },
      }).days,
    ).toBe(2.5);
  });

  it("accrues monthly from its first day, a twelfth a month", () => {
    const { days, shares } = entitlementOf({
      allowance: 24,
      accrual: "monthly",
      ...april,
      employment: started,
      use: { days: [], today: "2027-01-10" },
    });
    // 90 of 365 days, 5.9, rounded up to 6.
    expect(days).toBe(6);
    expect(shares).toHaveLength(3);
    expect(shares!.map(({ amount }) => amount)).toEqual([2, 2, 2]);
    const { shares: joiners } = entitlementOf({
      allowance: 24,
      accrual: "monthly",
      bounds: april.cutFrom,
      employment: { startDate: "2027-01-01" },
      use: { days: [], today: "2027-01-10" },
    });
    expect(shares).toEqual(joiners);
  });

  it("has the Floating Holidays in its days alone, and doesn't call them employed ones", () => {
    const held: HeldHolidays = {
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
        {
          country: "GB",
          year: 2027,
          holidays: [
            { name: "New Year's Day", date: "2027-01-01", regions: [] },
            { name: "Good Friday", date: "2027-03-26", regions: [] },
            { name: "Easter Monday", date: "2027-04-05", regions: [] },
          ],
        },
      ],
    };
    const entitlement = entitlementOf({
      allowance: 25,
      ...april,
      employment: started,
      held,
    });
    expect(entitlement).toMatchObject({ floatingHolidays: 2, days: 8.5 });
    expect(madeUpText("Annual leave", entitlement, "days").at(-1)).toBe(
      "Holidays float: 2 fall on a Working day this Leave year, adding 2 days.",
    );
  });

  it("goes by the Step reached by its first day, where they count from the next Leave year", () => {
    // 20 months on 1 November 2026: after 1 April, before 1 January.
    expect(
      entitlementOf({
        allowance: 25,
        steps: { countFrom: "next", list: [{ months: 20, allowance: 30 }] },
        ...april,
        employment: started,
      }),
    ).toMatchObject({ allowance: 30, days: 7.5 });
  });

  it("keeps a Waiting period from the Worker's own Start date", () => {
    const waitingFor = (length: number) =>
      entitlementOf({
        allowance: 25,
        waitingPeriod: { length, unit: "months", variant: "nothingUntilEnd" },
        ...april,
        employment: started,
      });
    // Over on 1 September 2025.
    expect(waitingFor(6)).toMatchObject({ days: 6.5 });
    expect(waitingFor(6).waitingPeriod).toBeUndefined();
    // Over on 1 March 2027: 31 of 365 days, 2.1.
    expect(waitingFor(24)).toMatchObject({
      days: 2.5,
      proRated: {
        from: { day: "2027-03-01", reason: "waitingPeriod" },
        days: 31,
        of: 365,
      },
      waitingPeriod: { yoursFrom: "2027-03-01" },
    });
    expect(waitingFor(24).proRated?.from?.reason).not.toBe("cutDown");
  });
});

const fiveForThreeMonths: CarryOverRule = {
  tiers: [{ cap: 5, expiryMonths: 3 }],
  deficitCarries: false,
  protectedBy: [],
};

describe("What a cut-down Leave year's end does", () => {
  it("carries all that's left to the last day of the next, and any deficit, whatever the Tiers say", () => {
    expect(ruleEnding(fiveForThreeMonths, april.cutFrom)).toEqual({
      tiers: [{ cap: "unlimited", expiryMonths: 12 }],
      deficitCarries: true,
      protectedBy: [],
    });
    expect(ruleEnding(fiveForThreeMonths, undefined)).toBe(fiveForThreeMonths);
  });

  it("still keeps the days a protecting Type keeps for longer than that", () => {
    expect(
      ruleEnding(
        {
          ...fiveForThreeMonths,
          protectedBy: [
            { typeId: "sickness", expiryMonths: 15 },
            { typeId: "maternity", expiryMonths: null },
            { typeId: "parental", expiryMonths: 6 },
          ],
        },
        april.cutFrom,
      ).protectedBy.map(({ typeId }) => typeId),
    ).toEqual(["sickness", "maternity"]);
  });

  it("is forecast as that, saying so", () => {
    const forecast = {
      lastDay: "2027-02-28",
      ended: false,
      left: 4.5,
      carried: 4.5,
      lapse: 0,
      deficitCarries: true,
      expiryDate: "2028-02-29",
      cutDown: true,
    } as const;
    expect(yearEndText(forecast, "days")).toEqual({
      when: "On 28 Feb:",
      what: "4.5 days will carry over",
      detail:
        "all that’s left, usable to 29 Feb 2028, as this Leave year was cut down",
    });
    expect(
      yearEndText(
        { ...forecast, left: -1.5, carried: -1.5, expiryDate: null },
        "days",
      ),
    ).toEqual({
      when: "On 28 Feb:",
      what: "1.5 days over will carry into next year",
      detail: "as this Leave year was cut down",
    });
  });

  it("explains its Carry-over by that, not by a changed Policy", () => {
    const carryOver: CarryOver = {
      id: "cut-down",
      typeId: "annual",
      yearFirstDay: "2027-01-01",
      yearLastDay: "2027-02-28",
      anchor: "2027-03-01",
      cutFrom: march.cutFrom,
      allowance: 25,
      leftOver: 4.5,
      days: 4.5,
      rule: ruleEnding(fiveForThreeMonths, march.cutFrom),
    };
    const sentences = carryOverEntryText(
      carryOver,
      undefined,
      fiveForThreeMonths,
    );
    expect(sentences.at(-1)).toBe(
      "That Leave year was cut down, so all that was left carried over, whatever the Policy says.",
    );
    expect(sentences.join(" ")).not.toContain("The Policy now says");
    const deficit = entitlementOf({
      allowance: 25,
      bounds: { start: "2027-03-01", end: "2028-02-29" },
      employment: started,
      carryOvers: [{ ...carryOver, leftOver: -1.5, days: -1.5 }],
    });
    expect(madeUpText("Annual leave", deficit, "days").at(-1)).toBe(
      "1.5 days taken off: the Leave year to 28 Feb 2027 ended 1.5 days over, and a Leave year cut down carries it over.",
    );
  });
});

describe("Days carried into a cut-down Leave year", () => {
  /** 5 carried from 2026, to use by 31 May 2027, after it ends. */
  const carried: CarryOver = {
    id: "from-2026",
    typeId: "annual",
    yearFirstDay: "2026-01-01",
    yearLastDay: "2026-12-31",
    anchor: "2027-01-01",
    allowance: 25,
    leftOver: 10,
    days: 5,
    rule: {
      tiers: [{ cap: 5, expiryMonths: 5 }],
      deficitCarries: false,
      protectedBy: [],
    },
  };
  const day = (date: string): StandingDay => ({
    typeId: "annual",
    state: "approved",
    date,
    amount: 1,
    minutes: 480,
  });
  const balance = (days: StandingDay[]): Balance =>
    balancesOf({
      leaveYear: { year: 2026, ...april },
      types: [
        {
          type: { id: "annual", name: "Annual leave", family: "leave" },
          settings: {
            approval: true,
            backdating: "none",
            counting: {
              per: "leaveYear",
              allowance: 25,
              carryOver: fiveForThreeMonths,
            },
          },
        } as Parameters<typeof balancesOf>[0]["types"][number],
      ],
      ...started,
      leavingDate: null,
      days,
      today: "2027-02-10",
      adjustments: [],
      carryOvers: [carried],
    })[0]!;

  it("are used before its own, which last longer, and pass on with their own date", () => {
    const { entitlement, yearEnd, left } = balance([
      day("2027-02-01"),
      day("2027-02-02"),
    ]);
    expect(left).toBe(9.5);
    expect(entitlement.uses).toMatchObject([{ used: 2, unused: 3, lapse: 0 }]);
    expect(yearEnd).toMatchObject({
      left: 9.5,
      passing: 3,
      carried: 6.5,
      lapse: 0,
      cutDown: true,
    });
  });

  it("go first to a request too", () => {
    const [leaves] = leavesOf([balance([])], "annual", [
      day("2027-02-15"),
      day("2027-02-16"),
    ]);
    expect(leaves?.pots).toMatchObject({
      carried: [{ days: 2, to: 3 }],
      thisYears: { days: 0 },
    });
  });
});

const calendar: WorkingCalendar = {
  workingWeek: [1, 2, 3, 4, 5],
  holidays: {},
  closures: {},
  workedHolidays: {},
  floatingHolidays: {},
};
const fortnight: Requirement = {
  kind: "requirement",
  id: "a-fortnight",
  length: { amount: 2, unit: "weeks" },
};
const summer: Requirement = {
  ...fortnight,
  id: "summer",
  season: { from: { day: 1, month: 5 }, to: { day: 31, month: 10 } },
};
const winter: Requirement = {
  ...fortnight,
  id: "winter",
  season: { from: { day: 1, month: 2 }, to: { day: 30, month: 6 } },
};
const judged = (rules: Requirement[]) => ({
  rules,
  pieces: [],
  calendar,
  employed: { startDate: "2025-03-01", leavingDate: null },
});

describe("A cut-down Leave year's Requirements", () => {
  it("are cut to its share, however short: 2 weeks over 59 days is 1.5 days", () => {
    expect(
      requirementsOf({
        dayCount: undefined,
        ...judged([fortnight]),
        ...march,
        today: "2027-01-05",
      }),
    ).toMatchObject([
      {
        length: { amount: 1.5, unit: "days" },
        cutDownFrom: { amount: 2, unit: "weeks" },
        madeUp:
          "The day after the last Leave year that had ended, 1 Jan 2027, leaves 59 of the Leave year’s 365 days, so 2 weeks in one go is cut down to 1.5 days in one go, rounded down to the nearest half day.",
      },
    ]);
  });

  it("ask nothing where the Season opens outside its days, and a cut length where it opens inside", () => {
    expect(
      requirementsOf({
        dayCount: undefined,
        ...judged([summer, winter]),
        ...march,
        today: "2027-01-05",
      }).map(({ rule, length }) => ({ id: rule.id, length })),
    ).toEqual([{ id: "winter", length: { amount: 1.5, unit: "days" } }]);
  });

  it("don't push out the closed year's while its Season runs on past them", () => {
    // Closed 2026 opened its Season on 1 November, to 30 April 2027.
    const long: Requirement = {
      ...fortnight,
      id: "long",
      season: { from: { day: 1, month: 11 }, to: { day: 30, month: 4 } },
    };
    const leaveYears = leaveYearsOf({
      leaveYear: { day: 1, month: 3 },
      startDate: "2025-03-01",
      carryOvers: [
        { yearFirstDay: "2026-01-01", yearLastDay: "2026-12-31" },
        {
          yearFirstDay: "2027-01-01",
          yearLastDay: "2027-02-28",
          cutFrom: march.cutFrom,
        },
      ],
    });
    expect(
      cardRequirementsOf({
        dayCount: undefined,
        ...judged([long]),
        leaveYears,
        leaveYear: {
          year: 2027,
          bounds: { start: "2027-03-01", end: "2028-02-29" },
        },
        today: "2027-03-10",
      }).map(({ line }) => line),
    ).toEqual([
      "2 weeks in one go, 1 Nov 2026 – 30 Apr 2027: not yet booked",
      "2 weeks in one go, 1 Nov 2027 – 30 Apr 2028: not yet booked",
    ]);
  });
});
