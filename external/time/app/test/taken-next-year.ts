/**
 * Leave earned in one Leave year and taken in the next (ADR 0125), as
 * Belgium's: 20 days a calendar year, all that's left carried for 12 months.
 */
import type { StandingDay } from "../lib/balances.ts";
import type { CarryOver } from "../lib/carry-overs.ts";
import { addDays } from "../lib/days.ts";
import { leaveYearHolding, leaveYearsOf } from "../lib/leave-year.ts";
import { type CarryOverRule, unlimited } from "../lib/policies.ts";
import { balancesOf } from "./entitlements.ts";

export const annual = {
  id: "annual",
  name: "Annual leave",
  family: "leave",
} as const;
export const allForAYear: CarryOverRule = {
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

/** The Balance of the Leave year holding `in`, or `on`, as it stands on `on`. */
export function balanceOf({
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

export const carriedFrom2027 = (days: number): CarryOver => ({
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

/** A day off on each of `days` days from `from`. */
export const leave = (from: string, days: number): StandingDay[] =>
  Array.from({ length: days }, (_, index) => ({
    typeId: annual.id,
    state: "approved" as const,
    date: addDays(from, index),
    amount: 1,
    minutes: 480,
  }));
