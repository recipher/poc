// @vitest-environment node
import { describe, expect, it } from "vitest";

import { balancesOf } from "../test/entitlements.ts";
import { earnedBy, type StandingDay } from "./balances.ts";
import type { CarryOver } from "./carry-overs.ts";
import { addDays } from "./days.ts";
import { leaveYearHolding, leaveYearsOf } from "./leave-year.ts";
import { type CarryOverRule, unlimited } from "./policies.ts";

// Leave earned in one Leave year and taken in the next (ADR 0125), as
// Belgium's: 20 days a calendar year, all that's left carried for 12 months.

const annual = { id: "annual", name: "Annual leave", family: "leave" } as const;
const allForAYear: CarryOverRule = {
  tiers: [{ cap: unlimited, expiryMonths: 12 }],
  deficitCarries: false,
  protectedBy: [],
};

type Asked = Partial<Omit<Parameters<typeof balancesOf>[0], "types">> & {
  on: string;
  in?: string;
  counting?: object;
  yearStarts?: { day: number; month: number };
};

function balanceOf({
  on,
  in: held = on,
  counting = {},
  yearStarts = { day: 1, month: 1 },
  ...given
}: Asked) {
  const startDate = given.startDate ?? "2027-01-01";
  const leaveYears = leaveYearsOf({
    leaveYear: yearStarts,
    startDate,
    carryOvers: given.carryOvers ?? [],
  });
  return balancesOf({
    days: [],
    ...given,
    startDate,
    today: on,
    leaveYears,
    leaveYear: leaveYearHolding(leaveYears, held),
    types: [
      {
        type: annual,
        settings: {
          approval: true,
          backdating: "unlimited",
          counting: {
            per: "leaveYear",
            allowance: 20,
            accrual: "monthly",
            canBeTaken: "nextYear",
            carryOver: allForAYear,
            ...counting,
          },
        },
      },
    ],
  })[0]!;
}

const carriedFrom2027 = (days: number): CarryOver => ({
  id: "carried",
  typeId: annual.id,
  yearFirstDay: "2027-01-01",
  yearLastDay: "2027-12-31",
  anchor: "2028-01-01",
  rule: allForAYear,
  allowance: 20,
  takenNextYear: true,
  leftOver: days,
  days,
});

describe("Leave taken only from the next Leave year", () => {
  it("shows none to use in the Leave year it's earned, and what's earned so far apart", () => {
    const balance = balanceOf({ on: "2027-07-15" });

    expect(balance.entitlement.days).toBe(0);
    expect(balance.left).toBe(0);
    expect(balance.forNextYear).toMatchObject({
      usableFrom: "2028-01-01",
      days: 20,
      early: 0,
    });
    expect(balance.forNextYear!.earned).toBeCloseTo(10);
  });

  it("is all there from the next Leave year's first day, while that one's builds up", () => {
    const balance = balanceOf({
      on: "2028-01-01",
      carryOvers: [carriedFrom2027(20)],
    });

    expect(balance.left).toBe(20);
    expect(balance.forNextYear).toMatchObject({
      usableFrom: "2029-01-01",
      days: 20,
      earned: 0,
    });
  });

  const leave = (from: string, days: number): StandingDay[] =>
    Array.from({ length: days }, (_, index) => ({
      typeId: annual.id,
      state: "approved" as const,
      date: addDays(from, index),
      amount: 1,
      minutes: 480,
    }));

  it("takes early leave off what passes on: 20 earned and 5 taken early leaves 15", () => {
    const days = leave("2027-06-07", 5);
    const during = balanceOf({ on: "2027-11-30", days });
    expect(during.left).toBe(-5);
    expect(during.forNextYear).toMatchObject({ days: 20, early: 5 });
    expect(during.yearEnd).toMatchObject({ left: 15, carried: 15, lapse: 0 });

    // As the Carry-over is made, the day after.
    const closing = balanceOf({
      on: "2028-01-01",
      in: "2027-12-31",
      days,
      closes: true,
    });
    expect(closing.left).toBe(15);
    expect(closing.forNextYear).toBeUndefined();
  });

  it("forecasts the days carried in lapsing, and only what the year earned carrying over", () => {
    const balance = balanceOf({
      on: "2028-12-01",
      carryOvers: [carriedFrom2027(20)],
      days: leave("2028-07-03", 12),
    });
    expect(balance.left).toBe(8);
    expect(balance.yearEnd).toMatchObject({ left: 28, carried: 20, lapse: 8 });
  });

  it("uses days carried in that outlast the year before what it's earning", () => {
    const outlasting: CarryOver = {
      ...carriedFrom2027(20),
      rule: {
        ...allForAYear,
        tiers: [{ cap: unlimited, expiryMonths: 24 }],
      },
    };
    const balance = balanceOf({
      on: "2028-12-01",
      startDate: "2027-01-01",
      carryOvers: [outlasting],
      days: leave("2028-07-03", 12),
    });
    expect(balance.entitlement.uses).toMatchObject([{ used: 12, unused: 8 }]);
    // 8 pass through with their own date, and 20 are carried anew.
    expect(balance.yearEnd).toMatchObject({
      left: 28,
      passing: 8,
      carried: 20,
    });
  });

  it("joins the Balance on the Leaving date, beside last year's, and not before", () => {
    const asked = {
      leavingDate: "2028-06-30",
      carryOvers: [carriedFrom2027(20)],
      days: leave("2028-03-06", 8),
    };
    const before = balanceOf({ ...asked, on: "2028-06-29" });
    expect(before.left).toBe(12);
    // 182 of 366 days: 20 × 182 / 366 = 9.95, up to 10.
    expect(before.forNextYear).toMatchObject({
      days: 10,
      usableFrom: "2028-06-30",
      onLeaving: true,
    });
    const on = balanceOf({ ...asked, on: "2028-06-30" });
    expect(on.left).toBe(22);
    expect(on.forNextYear).toBeUndefined();
    expect(
      balanceOf({ ...asked, on: "2028-09-01", in: "2028-06-30" }).left,
    ).toBe(22);
  });

  it("joins it on a Leaving date that's the Leave year's last day too", () => {
    const leavingDate = "2027-12-31";
    expect(balanceOf({ leavingDate, on: "2027-12-30" }).left).toBe(0);
    expect(balanceOf({ leavingDate, on: "2027-12-31" }).left).toBe(20);
  });

  it("keeps Yearly additions with the Allowance, and Adjustments and Floating Holidays usable", () => {
    const balance = balanceOf({
      on: "2027-07-15",
      yearlyAdditions: {
        country: "BE",
        made: [
          {
            id: "a",
            typeId: annual.id,
            country: "BE",
            unit: "days",
            days: 2,
            reason: "Age",
            firstYearStart: "2027-01-01",
            lastYearStart: null,
          },
        ],
      } as never,
      adjustments: [
        {
          id: "b",
          typeId: annual.id,
          days: 3,
          reason: "Untaken in 2026",
          leaveYearStart: "2027-01-01",
          madeAt: "2027-01-04T09:00:00Z",
          madeBy: { name: "Alice" },
        },
      ],
    });
    expect(balance.left).toBe(3);
    expect(balance.forNextYear!.days).toBe(22);
    expect(balance.forNextYear!.earned).toBeCloseTo(11);
    expect(balance.noneYet).toBeUndefined();
  });

  it("cuts what's earned as Accrual does: part-timers, joiners, Steps and paused days", () => {
    const joined = balanceOf({ on: "2027-10-15", startDate: "2027-07-01" });
    // 184 of 365 days: 10.08, up to 10.5.
    expect(joined.forNextYear!.days).toBe(10.5);

    const stepped = balanceOf({
      on: "2027-10-15",
      startDate: "2022-01-01",
      counting: {
        steps: {
          countFrom: "reached",
          list: [{ months: 60, allowance: 24 }],
        },
      },
    });
    expect(stepped.forNextYear!.days).toBe(24);

    const paused = balanceOf({
      on: "2027-10-15",
      counting: { pausedBy: ["unpaid"] },
      pausing: [
        {
          typeId: "unpaid",
          typeName: "Unpaid leave",
          state: "approved",
          firstDay: "2027-04-01",
          lastDay: "2027-06-30",
          startsAfternoon: false,
          endsMorning: false,
        },
      ],
    });
    expect(paused.entitlement.days).toBe(0);
    expect(paused.forNextYear!.days).toBeCloseTo(15);
  });

  it("builds up a share in a Leave year cut short by a moved start, with last year's all there to use", () => {
    const balance = balanceOf({
      on: "2028-02-10",
      yearStarts: { day: 1, month: 4 },
      carryOvers: [carriedFrom2027(20)],
    });
    expect(balance.bounds).toMatchObject({
      start: "2028-01-01",
      end: "2028-03-31",
    });
    expect(balance.left).toBe(20);
    // 91 of 366 days: 20 × 91/366 = 4.97.
    expect(balance.forNextYear).toMatchObject({
      days: 5,
      yearStart: "2028-04-01",
      usableFrom: "2028-04-01",
    });
  });

  it("counts in hours and calendar days alike", () => {
    const hours = balanceOf({
      on: "2027-07-15",
      counting: { unit: "hours", allowance: 9600 },
      days: leave("2027-05-03", 1),
    });
    expect(hours.left).toBe(-480);
    expect(hours.forNextYear).toMatchObject({ days: 9600, early: 480 });
    expect(
      balanceOf({
        on: "2027-07-15",
        counting: { unit: "calendarDays", allowance: 30 },
      }).forNextYear!.days,
    ).toBe(30);
  });

  describe("in a first Leave year", () => {
    it("says from when there'll be any to take", () => {
      expect(
        balanceOf({ on: "2027-07-15", startDate: "2027-07-01" }).noneYet,
      ).toMatchObject({ from: "2028-01-01", takenNextYear: true });
    });

    it("waits out a Waiting period that ends in the next Leave year", () => {
      const waitingPeriod = {
        length: 6,
        unit: "months",
        variant: "creditedAtEnd",
      };
      const first = balanceOf({
        on: "2027-11-15",
        startDate: "2027-10-01",
        counting: { waitingPeriod },
      });
      expect(first.noneYet).toMatchObject({ from: "2028-04-01" });
      expect(first.forNextYear).toMatchObject({
        yearStart: "2028-01-01",
        usableFrom: "2028-04-01",
        days: 5.5,
        earned: 0,
      });
      const next = balanceOf({
        on: "2028-02-01",
        startDate: "2027-10-01",
        counting: { waitingPeriod },
        carryOvers: [carriedFrom2027(5.5)],
      });
      expect(earnedBy(next, "2028-03-31")).toBe(0);
      expect(earnedBy(next, "2028-04-01")).toBe(5.5);
    });

    it("earns nothing in one that does until it's over, so takes a Leave year longer", () => {
      const balance = balanceOf({
        on: "2027-11-15",
        startDate: "2027-10-01",
        counting: {
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "nothingUntilEnd",
          },
        },
      });
      expect(balance.forNextYear).toBeUndefined();
      expect(balance.noneYet).toMatchObject({ from: "2029-01-01" });
    });

    it("says so in none after it, whose Carry-over isn't known yet", () => {
      expect(
        balanceOf({ on: "2027-07-15", in: "2028-07-15" }).noneYet,
      ).toBeUndefined();
    });
  });

  it("reads a closed Leave year by the choice its Carry-over stored", () => {
    const closed = { on: "2028-03-01", in: "2027-12-31" };
    const stored = balanceOf({
      ...closed,
      carryOvers: [carriedFrom2027(20)],
      counting: { canBeTaken: "asEarned" },
    });
    expect(stored).toMatchObject({ left: 0, forNextYear: { days: 20 } });

    const before = carriedFrom2027(20);
    delete before.takenNextYear;
    const asEarned = balanceOf({ ...closed, carryOvers: [before] });
    expect(asEarned.left).toBe(20);
    expect(asEarned.forNextYear).toBeUndefined();
  });

  it("changes nothing where it's taken as it's earned, or given upfront", () => {
    for (const counting of [
      { canBeTaken: undefined },
      { canBeTaken: "asEarned" },
      { accrual: "upfront" },
    ]) {
      const balance = balanceOf({ on: "2027-07-15", counting });
      expect(balance.left).toBe(20);
      expect(balance.forNextYear).toBeUndefined();
    }
  });
});
