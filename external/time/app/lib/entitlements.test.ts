import { describe, expect, it } from "vitest";

import { workerEntitlements } from "./entitlements.ts";
import { noCarryOver } from "./policies.ts";

describe("A Worker's Entitlements", () => {
  it("take the Step that counts for this Leave year, and for the next", () => {
    const annual = {
      id: "annual",
      name: "Annual leave",
      family: "leave",
      archived: false,
    } as const;
    const { entitlements } = workerEntitlements({
      policies: [
        {
          id: "default",
          country: null,
          accountId: null,
          leaveYear: { day: 1, month: 1 },
          entries: {
            annual: {
              approval: true,
              backdating: "none",
              counting: {
                per: "leaveYear",
                allowance: 25,
                steps: {
                  countFrom: "reachedIn",
                  list: [
                    { months: 12, allowance: 26 },
                    { months: 24, allowance: 27 },
                  ],
                },
                carryOver: noCarryOver,
              },
            },
          },
        },
      ],
      types: [annual],
      worker: {
        country: "GB",
        accountId: null,
        accountArchived: false,
        startDate: "2026-07-01",
      },
      adjustments: [],
      today: "2027-02-01",
    });
    expect(entitlements).toMatchObject([
      { current: { allowance: 26, days: 26 }, next: { allowance: 27 } },
    ]);
  });
});
