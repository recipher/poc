import { describe, expect, it } from "vitest";

import { oldPayrollUrl } from "./old-payroll";

describe("oldPayrollUrl", () => {
  it("is the locally running one under sst dev, whatever the stage", () => {
    expect(oldPayrollUrl({ dev: true, stage: "johnny" })).toBe(
      "http://localhost:3333",
    );
    expect(oldPayrollUrl({ dev: true, stage: "qa" })).toBe(
      "http://localhost:3333",
    );
  });

  it("is qa's on qa", () => {
    expect(oldPayrollUrl({ dev: false, stage: "qa" })).toBe(
      "https://payroll.qa.testglobal.net",
    );
  });

  it("is the live one on production", () => {
    expect(oldPayrollUrl({ dev: false, stage: "production" })).toBe(
      "https://payroll.safeguardglobal.com",
    );
  });

  it("is unset on any other deployed stage", () => {
    expect(oldPayrollUrl({ dev: false, stage: "johnny" })).toBeUndefined();
  });
});
