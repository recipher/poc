import { describe, expect, it } from "vitest";

import { payrollUrl } from "./unmigrated";

// Payroll, an Unmigrated Application, is addressed per stage (ADR 0041).
describe("payrollUrl", () => {
  it("is the locally running Payroll under sst dev, whatever the stage", () => {
    expect(payrollUrl({ dev: true, stage: "johnny" })).toBe(
      "http://localhost:3333",
    );
    expect(payrollUrl({ dev: true, stage: "qa" })).toBe(
      "http://localhost:3333",
    );
  });

  it("is qa's Payroll on qa", () => {
    expect(payrollUrl({ dev: false, stage: "qa" })).toBe(
      "https://payroll.qa.testglobal.net",
    );
  });

  it("is the live Payroll on production", () => {
    expect(payrollUrl({ dev: false, stage: "production" })).toBe(
      "https://payroll.safeguardglobal.com",
    );
  });

  it("is unset on any other deployed stage", () => {
    expect(payrollUrl({ dev: false, stage: "johnny" })).toBeUndefined();
  });
});
