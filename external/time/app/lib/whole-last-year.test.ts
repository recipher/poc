// @vitest-environment node
import { describe, expect, it } from "vitest";

import { allowanceStripOf } from "./allowance-strip.ts";
import { balancesOf, entitlementOf } from "../test/entitlements.ts";
import { madeUpText } from "./entitlement-text.ts";
import {
  leaveYearHolding,
  leaveYearsOf,
  type StoredLeaveYear,
} from "./leave-year.ts";
import type { LeaveYear } from "./leave-year-setting.ts";
import { noCarryOver, type PerLeaveYear } from "./policies.ts";

const year = { start: "2026-01-01", end: "2026-12-31" };
const whole = {
  allowance: 20,
  wholeLastYearFrom: "first",
  bounds: year,
} as const;

const daysAWeek = (days: number, from: string) => ({
  id: `${days} from ${from}`,
  from,
  weeks: 1,
  minutes: Array.from({ length: 7 }, (_, day) => (day < days ? 480 : 0)),
});
const fullTimeWeek = { days: 5, minutes: 2400 };

const juneLeaver = { startDate: "2019-03-04", leavingDate: "2026-06-30" };

describe("The whole last Leave year for a leaver", () => {
  it("is the whole Allowance for someone of some years who leaves on 30 June, saying why", () => {
    const entitlement = entitlementOf({ ...whole, employment: juneLeaver });

    expect(entitlement).toEqual({
      allowance: 20,
      days: 20,
      wholeTo: "2026-06-30",
    });
    expect(madeUpText("Annual leave", entitlement, "days")).toEqual([
      "The Policy gives 20 days of Annual leave a Leave year.",
      "The Policy gives leavers the whole last Leave year, so the Leaving date, 30 Jun 2026, doesn’t cut it down.",
    ]);
  });

  it("is a share where the Policy doesn't say", () => {
    // 1 January to 30 June is 181 days: 20 × 181/365 = 9.9.
    expect(
      entitlementOf({ allowance: 20, bounds: year, employment: juneLeaver }),
    ).toMatchObject({ days: 10, proRated: { to: "2026-06-30" } });
  });

  it("says nothing of a year they're employed all of, and gives none after the Leaving date's", () => {
    expect(
      entitlementOf({
        ...whole,
        employment: { startDate: "2019-03-04", leavingDate: "2026-12-31" },
      }),
    ).toEqual({ allowance: 20, days: 20 });
    expect(
      entitlementOf({
        ...whole,
        employment: { startDate: "2019-03-04", leavingDate: "2025-12-31" },
      }).days,
    ).toBe(0);
  });

  it("is still cut by the Start date, unless joiners get the whole first year too", () => {
    const joinsAndLeaves = {
      ...whole,
      employment: { startDate: "2026-04-01", leavingDate: "2026-06-30" },
    };
    const entitlement = entitlementOf(joinsAndLeaves);
    // 1 April to 31 December is 275 days: 20 × 275/365 = 15.1.
    expect(entitlement).toEqual({
      allowance: 20,
      days: 15.5,
      wholeTo: "2026-06-30",
      proRated: {
        from: { day: "2026-04-01", reason: "startDate" },
        days: 275,
        of: 365,
      },
    });

    const both = entitlementOf({ ...joinsAndLeaves, wholeFirstYear: true });
    expect(both).toEqual({
      allowance: 20,
      days: 20,
      wholeFrom: "2026-04-01",
      wholeTo: "2026-06-30",
    });
    expect(madeUpText("Annual leave", both, "days").slice(1)).toEqual([
      "The Policy gives joiners the whole first Leave year, so the Start date, 1 Apr 2026, doesn’t cut it down.",
      "The Policy gives leavers the whole last Leave year, so the Leaving date, 30 Jun 2026, doesn’t cut it down.",
    ]);
  });

  it("is still cut by a Waiting period, and is none where they leave during it", () => {
    const waiting = (
      length: number,
      variant: "nothingUntilEnd" | "creditedAtEnd",
    ) => ({
      ...whole,
      employment: { startDate: "2026-02-01", leavingDate: "2026-06-30" },
      waitingPeriod: { length, unit: "months", variant } as const,
    });
    // 1 April to 31 December is 275 days.
    expect(entitlementOf(waiting(2, "nothingUntilEnd")).days).toBe(15.5);
    // 1 February to 31 December is 334 days: 20 × 334/365 = 18.3.
    expect(entitlementOf(waiting(2, "creditedAtEnd"))).toMatchObject({
      days: 18.5,
      shares: [{ on: "2026-04-01", amount: 18.5 }],
    });
    for (const variant of ["nothingUntilEnd", "creditedAtEnd"] as const) {
      const during = waiting(6, variant);
      const entitlement = entitlementOf(during);
      expect(entitlement.days).toBe(0);
      expect(entitlement).toEqual(
        entitlementOf({ ...during, wholeLastYearFrom: undefined }),
      );
    }
  });

  it("is still cut by a Leave year that moved", () => {
    // 1 April to 31 December is 275 days.
    expect(
      entitlementOf({
        ...whole,
        bounds: { start: "2026-04-01", end: "2026-12-31" },
        cutFrom: year,
        employment: juneLeaver,
      }),
    ).toMatchObject({
      days: 15.5,
      wholeTo: "2026-06-30",
      proRated: { from: { reason: "cutDown" }, days: 275 },
    });
  });

  it("goes by the Working pattern in force on the Leaving date for the rest of the year, whatever comes later", () => {
    const entitlement = entitlementOf({
      ...whole,
      employment: juneLeaver,
      proRateBy: {
        patterns: [
          daysAWeek(5, "2019-03-04"),
          daysAWeek(3, "2026-04-01"),
          daysAWeek(1, "2026-07-01"),
        ],
        fullTimeWeek,
      },
    });
    // 90 days at 100% and 275 at 60%: 20 × 255/365 = 13.97.
    expect(entitlement).toMatchObject({
      days: 14,
      proRated: {
        days: 365,
        periods: [
          { from: "2026-01-01", to: "2026-03-31", days: 90, ratio: 1 },
          { from: "2026-04-01", to: "2026-12-31", days: 275, ratio: 0.6 },
        ],
      },
    });
    expect(entitlement.proRated).not.toHaveProperty("to");
  });

  it("draws nothing of a pattern from after the Leaving date where it isn't pro-rated", () => {
    expect(
      allowanceStripOf(
        {
          bounds: year,
          unit: "days",
          entitlement: entitlementOf({ ...whole, employment: juneLeaver }),
        },
        {
          patterns: [daysAWeek(3, "2026-09-01")],
          workingWeek: [1, 2, 3, 4, 5],
          standardDay: 480,
        },
      ),
    ).toEqual([]);
  });

  it("gives no Step they'd have reached only after leaving", () => {
    const stepped = {
      ...whole,
      steps: { countFrom: "reachedIn", list: [{ months: 60, allowance: 25 }] },
    } as const;
    const daysOf = (leavingDate: string) =>
      entitlementOf({
        ...stepped,
        employment: { startDate: "2021-07-01", leavingDate },
      }).days;
    expect(daysOf("2026-06-30")).toBe(20);
    expect(daysOf("2026-07-01")).toBe(25);
  });

  it("is given in hours and calendar days too", () => {
    expect(
      entitlementOf({
        ...whole,
        allowance: 9600,
        unit: "hours",
        employment: juneLeaver,
      }).days,
    ).toBe(9600);
    expect(
      entitlementOf({
        ...whole,
        allowance: 30,
        unit: "calendarDays",
        employment: juneLeaver,
      }).days,
    ).toBe(30);
  });

  it("counts Floating Holidays only to the Leaving date, and says so", () => {
    const holiday = (name: string, date: string) => ({
      name,
      date,
      regions: [],
    });
    const entitlement = entitlementOf({
      ...whole,
      employment: juneLeaver,
      held: {
        worker: { country: "SE", region: null },
        countryYears: [
          {
            country: "SE",
            year: 2026,
            holidays: [
              holiday("Good Friday", "2026-04-03"),
              holiday("Christmas Day", "2026-12-25"),
            ],
          },
        ],
        workingWeek: [1, 2, 3, 4, 5],
      },
    });
    expect(entitlement).toMatchObject({ days: 21, floatingHolidays: 1 });
    expect(madeUpText("Annual leave", entitlement, "days").at(-1)).toBe(
      "Holidays float: 1 falls on a Working day while employed this Leave year, adding 1 day.",
    );
  });
});

describe("The Leave year it's given from", () => {
  const january: LeaveYear = { month: 1, day: 1 };
  const annual = (of: Partial<PerLeaveYear>) => ({
    type: { id: "annual", name: "Annual leave", family: "leave" } as const,
    settings: {
      approval: true,
      backdating: "none",
      counting: {
        per: "leaveYear",
        allowance: 20,
        carryOver: noCarryOver,
        ...of,
      },
    } as const,
  });
  /** What someone has in the Leave year they leave in. */
  const lastYear = (
    startDate: string,
    leavingDate: string,
    of: Partial<PerLeaveYear>,
    {
      leaveYear = january,
      closed = [],
      serviceDate,
    }: {
      leaveYear?: LeaveYear;
      closed?: readonly StoredLeaveYear[];
      serviceDate?: string;
    } = {},
  ) => {
    const leaveYears = leaveYearsOf({
      leaveYear,
      startDate,
      carryOvers: closed,
    });
    return balancesOf({
      leaveYear: leaveYearHolding(leaveYears, leavingDate),
      leaveYears,
      types: [annual(of)],
      startDate,
      serviceDate: serviceDate ?? null,
      leavingDate,
      days: [],
      today: leavingDate,
    })[0]!.entitlement;
  };

  it.each([
    ["first", "2026-02-01", true],
    ["second", "2026-02-01", false],
    ["second", "2025-11-03", true],
    ["third", "2025-11-03", false],
    ["third", "2024-12-31", true],
    ["off", "2019-03-04", false],
    [undefined, "2019-03-04", false],
  ] as const)(
    "from the %s, someone who started on %s and leaves in June 2026: %s",
    (wholeLastYearFrom, startDate, given) => {
      const { wholeTo, proRated } = lastYear(startDate, "2026-06-30", {
        ...(wholeLastYearFrom && { wholeLastYearFrom }),
      });
      expect(wholeTo).toBe(given ? "2026-06-30" : undefined);
      expect(proRated?.to).toBe(given ? undefined : "2026-06-30");
    },
  );

  it("takes no notice of the Service date", () => {
    expect(
      lastYear(
        "2026-02-01",
        "2026-06-30",
        { wholeLastYearFrom: "second" },
        { serviceDate: "2015-01-01" },
      ).wholeTo,
    ).toBeUndefined();
  });

  it("counts from the Start date where the Leave year does", () => {
    const leaving = (leavingDate: string) =>
      lastYear(
        "2025-05-10",
        leavingDate,
        { wholeLastYearFrom: "second" },
        { leaveYear: { from: "startDate", months: 0 } },
      ).days;
    // 10 May 2025 to 9 May 2026 is their first.
    expect(leaving("2026-04-09")).toBeLessThan(20);
    expect(leaving("2026-05-10")).toBe(20);
  });

  it("counts a Leave year cut down because its start moved as one", () => {
    // 2025 closed on the calendar year, then the Policy starts it on 1 April:
    // 1 January to 31 March 2026 is the second, cut down.
    const moved = {
      leaveYear: { month: 4, day: 1 },
      closed: [{ yearFirstDay: "2025-01-01", yearLastDay: "2025-12-31" }],
    };
    const from = { wholeLastYearFrom: "third" } as const;
    expect(lastYear("2025-06-02", "2026-02-27", from, moved).wholeTo).toBe(
      undefined,
    );
    expect(lastYear("2025-06-02", "2026-06-30", from, moved)).toEqual(
      expect.objectContaining({ days: 20, wholeTo: "2026-06-30" }),
    );
  });

  it("means nothing with monthly Accrual", () => {
    const { days, wholeTo } = lastYear("2019-03-04", "2026-06-30", {
      wholeLastYearFrom: "first",
      accrual: "monthly",
    });
    expect(wholeTo).toBeUndefined();
    expect(days).toBe(10);
  });
});

describe("A closed Leave year", () => {
  const closing = (wholeLastYearFrom?: "first" | "third") => ({
    id: "one",
    typeId: "annual",
    yearFirstDay: year.start,
    yearLastDay: year.end,
    anchor: "2027-01-01",
    rule: noCarryOver,
    allowance: 20,
    leftOver: 0,
    days: 0,
    ...(wholeLastYearFrom && { wholeLastYearFrom }),
  });
  const closedDays = (
    stored: "first" | "third" | undefined,
    startDate: string,
    /** What the Policy says now. */
    now?: "first",
  ) => {
    const carryOvers = [closing(stored)];
    return entitlementOf({
      ...whole,
      wholeLastYearFrom: now,
      employment: { startDate, leavingDate: "2026-06-30" },
      carryOvers,
      leaveYears: leaveYearsOf({
        leaveYear: { month: 4, day: 1 },
        startDate,
        carryOvers,
      }),
    }).days;
  };

  it("goes by what its Carry-over stored, whatever the Policy says now", () => {
    expect(closedDays("first", "2019-03-04")).toBe(20);
    expect(closedDays(undefined, "2019-03-04", "first")).toBe(10);
  });

  it("counts the Leave years before it as it started, not as the Policy says now", () => {
    // Calendar years since 8 January 2025: 2026 is the second, though by
    // years from April it would be the third.
    expect(closedDays("third", "2025-01-08", "first")).toBe(10);
    expect(closedDays("third", "2024-01-08")).toBe(20);
  });
});
