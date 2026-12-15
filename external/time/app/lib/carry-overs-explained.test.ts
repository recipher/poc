import { describe, expect, it } from "vitest";

import { policyChangedText } from "./carry-overs-explained.ts";
import type { CarryOverRule } from "./policies.ts";

const rule = (
  protectedBy: CarryOverRule["protectedBy"] = [],
  cap: number | null = 5,
): CarryOverRule => ({
  cap,
  expiryMonths: 3,
  deficitCarries: false,
  protectedBy,
});
const sickness = { typeId: "sickness", expiryMonths: 18 };
const maternity = { typeId: "maternity", expiryMonths: null };

describe("What the Carry-overs view says of a rule today's Policy has changed", () => {
  it("says nothing where the rule is the same, protecting Types in any order", () => {
    expect(
      policyChangedText(
        rule([sickness, maternity]),
        rule([maternity, sickness]),
      ),
    ).toBeUndefined();
  });

  it("says the Policy has changed where its cap, expiry or deficit has", () => {
    expect(policyChangedText(rule([sickness]), rule([], null))).toBe(
      "The Policy has changed since",
    );
  });

  it("says what changed where only its Protected days have", () => {
    expect(policyChangedText(rule(), rule([sickness]))).toBe(
      "The Policy now keeps Protected days",
    );
    expect(policyChangedText(rule([sickness]), rule())).toBe(
      "The Policy now keeps no Protected days",
    );
    expect(
      policyChangedText(
        rule([sickness]),
        rule([{ ...sickness, expiryMonths: 24 }]),
      ),
    ).toBe("The Policy’s Protected days have changed since");
  });
});
