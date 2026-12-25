import { describe, expect, it } from "vitest";

import { workerEntitlements } from "./entitlements.ts";
import type { PerLeaveYear } from "./leave-year-preview.ts";
import { type LeaveYear, noCarryOver } from "./policies.ts";

/** What a Worker from `startDate` has of the one Type, counted by `counting`. */
const entitled = ({
  leaveYear = { day: 1, month: 1 },
  startDate,
  today,
  ...counting
}: {
  leaveYear?: LeaveYear;
  startDate: string;
  today: string;
} & Pick<PerLeaveYear, "allowance" | "steps" | "waitingPeriod">) =>
  workerEntitlements({
    policies: [
      {
        id: "default",
        country: null,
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
    types: [
      { id: "annual", name: "Annual leave", family: "leave", archived: false },
    ],
    worker: {
      country: "GB",
      accountId: null,
      accountArchived: false,
      startDate,
    },
    adjustments: [],
    today,
  }).entitlements[0]!;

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
    ).toMatchObject({ from: "2028-05-01", beyondNextStep: true });
  });
});
