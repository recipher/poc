import { describe, expect, it } from "vitest";

import { balancesOf } from "../test/entitlements.ts";
import { noYearlyAdditions } from "./yearly-additions.ts";
import { effectivePolicy } from "./effective-policy.ts";
import { thisYearAndNext, workerEntitlements } from "./entitlements.ts";
import { leaveYearsOf } from "./leave-year.ts";
import { type LeaveYear } from "./leave-year-setting.ts";
import { noCarryOver, type PerLeaveYear, type Type } from "./policies.ts";

const types: Type[] = [
  { id: "annual", name: "Annual leave", family: "leave", archived: false },
];

function entitled({
  leaveYear = { day: 1, month: 1 },
  startDate,
  today,
  ...counting
}: {
  leaveYear?: LeaveYear;
  startDate: string;
  today: string;
} & Pick<PerLeaveYear, "allowance" | "steps" | "waitingPeriod">) {
  const worker = {
    id: "worker",
    country: "GB" as const,
    region: null,
    accountId: null,
    archived: false,
    startDate,
    serviceDate: null,
    leavingDate: null,
  };
  const policy = effectivePolicy({
    policies: [
      {
        id: "default",
        country: null,
        region: null,
        accountId: null,
        leaveYear,
        entries: {
          annual: {
            approval: true,
            backdating: "none",
            counting: {
              per: "leaveYear",
              carryOver: noCarryOver,
              ...counting,
            },
          },
        },
      },
    ],
    types,
    worker,
    accountArchived: false,
  });
  const leaveYears = leaveYearsOf({
    leaveYear: policy.leaveYear,
    startDate,
    carryOvers: [],
  });
  return workerEntitlements(
    {
      worker,
      policy,
      leaveYears,
      yearlyAdditions: noYearlyAdditions,
      adjustments: [],
      carryOvers: [],
      holidays: {
        worker: { country: "GB", region: null },
        countryYears: [],
        workingWeek: [1, 2, 3, 4, 5],
      },
      years: thisYearAndNext(today)({ leaveYears }).map((leaveYear) => ({
        leaveYear,
        balances: balancesOf({
          leaveYear,
          leaveYears,
          types: policy.types,
          startDate,
          days: [],
          today,
        }),
        days: [],
      })),
    },
    { types, goLive: "2025-01-01", today },
  ).entitlements[0]!;
}

describe("A Worker's Entitlements", () => {
  it("take the Step that counts for this Leave year, and for the next", () => {
    expect(
      entitled({
        allowance: 25,
        steps: {
          countFrom: "reachedIn",
          list: [
            { months: 12, allowance: 26 },
            { months: 24, allowance: 27 },
          ],
        },
        startDate: "2026-07-01",
        today: "2027-02-01",
      }),
    ).toMatchObject({
      current: { allowance: 26, days: 26 },
      next: { allowance: 27 },
    });
  });

  it("tell no amount to come that rests on a Step after the next, as the Balance card doesn't", () => {
    expect(
      entitled({
        leaveYear: { from: "startDate", months: 6 },
        allowance: 101,
        waitingPeriod: {
          length: 24,
          unit: "months",
          variant: "nothingUntilEnd",
        },
        steps: {
          countFrom: "reachedIn",
          list: [
            { months: 12, allowance: 102 },
            { months: 24, allowance: 103 },
            { months: 36, allowance: 104 },
          ],
        },
        startDate: "2026-05-01",
        today: "2026-06-15",
      }).noneYet,
    ).toMatchObject({ from: "2028-05-01", amountUntold: true });
  });

  it("forecast nothing carried where nothing's left, only in the year's last three months", () => {
    const inHand = (today: string) =>
      entitled({ allowance: 0, startDate: "2020-01-06", today });

    expect(inHand("2027-10-01").forecast).toMatchObject({
      lastDay: "2027-12-31",
      left: 0,
      carried: 0,
      lapse: 0,
    });
    expect(inHand("2027-09-30")).not.toHaveProperty("forecast");
  });
});
