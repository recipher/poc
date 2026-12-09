// The Unmigrated Applications' addresses on each stage (ADR 0041). Free of
// SST's globals, so its test and e2e can import it.

/** Payroll's address under `sst dev`: the locally running Payroll's. */
export const devPayrollUrl = "http://localhost:3333";

/**
 * Payroll's address: the locally running Payroll under `sst dev` (e2e's
 * included), `qa`'s on `qa`, the live one on `production`, and none on any
 * other stage, where the Shell leaves Payroll out of its sidebar.
 */
export function payrollUrl({
  dev,
  stage,
}: {
  dev: boolean;
  stage: string;
}): string | undefined {
  if (dev) return devPayrollUrl;
  if (stage === "qa") return "https://payroll.qa.testglobal.net";
  if (stage === "production") return "https://payroll.safeguardglobal.com";
  return undefined;
}
