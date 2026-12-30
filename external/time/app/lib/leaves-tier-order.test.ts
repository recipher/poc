// @vitest-environment node
import { describe, expect, it } from "vitest";

import { balanceOf, carriedFrom2027, leave } from "../test/taken-next-year.ts";
import { type CarryOver, withExtensions } from "./carry-overs.ts";
import { leavesOf } from "./leaves.ts";
import { leavesText } from "./leaves-text.ts";
import type { CarryOverRule } from "./policies.ts";

// Two Tiers, the first's days extended past the second's: the one way a
// second Tier's lapse sooner, as its rule has it last longer (ADR 0088).

const rule: CarryOverRule = {
  tiers: [
    { cap: 10, expiryMonths: 3 },
    { cap: 4, expiryMonths: 6 },
  ],
  deficitCarries: false,
  protectedBy: [],
};
const carryOver: CarryOver = withExtensions(
  {
    ...carriedFrom2027(10),
    rule,
    leftOver: 14,
    parts: [
      {
        protectorTypeId: null,
        protectorName: null,
        passing: false,
        expiryMonths: 6,
        useBy: "2028-06-30",
        days: 4,
        remindedAt: null,
        tier: 2,
      },
    ],
  },
  // From 31 March to 31 July.
  [
    {
      id: "extension",
      tier: 1,
      partId: null,
      extensionDays: 122,
      reason: "A busy spring",
      madeAt: "2028-03-01T09:00:00.000Z",
      madeBy: { name: "Ada" },
    },
  ],
);
const asked = {
  on: "2028-05-02",
  counting: { canBeTaken: "asEarned", carryOver: rule },
  carryOvers: [carryOver],
};

describe("asking for carried days whose first Tier was extended past the second", () => {
  it("takes the soonest to lapse first, as once it's Standing", () => {
    const request = leave("2028-05-08", 6);
    const [leaves] = leavesOf([balanceOf(asked)], "annual", request);
    expect(
      leaves!.pots!.carried.map(({ expiryDate, days, to }) => [
        expiryDate,
        days,
        to,
      ]),
    ).toEqual([
      ["2028-06-30", 4, 0],
      ["2028-07-31", 2, 8],
    ]);
    expect(leavesText("Annual leave", [leaves!]).warnings).toEqual([
      "8 days carried from 2027 will lapse after 31 Jul 2028.",
    ]);
    const { uses, partUses } = balanceOf({
      ...asked,
      days: request,
    }).entitlement;
    expect(uses).toMatchObject([{ used: 2, unused: 8 }]);
    expect(partUses).toMatchObject([[{ used: 4, unused: 0 }]]);
  });
});
