// @vitest-environment node
import { describe, expect, it } from "vitest";

import { carriedOf } from "./carry-overs.ts";

// The carry sum (ADR 0073): what carries over of what was left when a
// Leave year ends, by the rule of the Worker's Effective Policy.

const capped = (cap: number, deficitCarries = false) => ({
  cap,
  expiryMonths: 3,
  deficitCarries,
});

describe("The carry sum", () => {
  it("carries what was left, up to the cap", () => {
    expect(carriedOf(3, capped(5))).toBe(3);
    expect(carriedOf(7.5, capped(5))).toBe(5);
    expect(carriedOf(5, capped(5))).toBe(5);
    expect(carriedOf(0.5, capped(0.5))).toBe(0.5);
  });

  it("carries nothing without a cap", () => {
    expect(
      carriedOf(7.5, { cap: null, expiryMonths: null, deficitCarries: false }),
    ).toBe(0);
    expect(
      carriedOf(7.5, { cap: null, expiryMonths: null, deficitCarries: true }),
    ).toBe(0);
  });

  it("carries nothing when nothing was left", () => {
    expect(carriedOf(0, capped(5, true))).toBe(0);
  });

  it("carries a deficit in full, uncapped, where the rule carries one", () => {
    expect(carriedOf(-2, capped(5, true))).toBe(-2);
    expect(carriedOf(-8.5, capped(5, true))).toBe(-8.5);
    expect(
      carriedOf(-3, { cap: null, expiryMonths: null, deficitCarries: true }),
    ).toBe(-3);
  });

  it("writes a deficit off where the rule doesn't carry one", () => {
    expect(carriedOf(-2, capped(5))).toBe(0);
  });
});
