/**
 * The address on each stage of the application Payroll replaces (ADR 0041):
 * the locally running one's under `sst dev`, `qa`'s on `qa`, and the live one
 * on `production`. Free of SST's globals, so its test and e2e can import it.
 */
export function oldPayrollUrl({
  dev,
  stage,
}: {
  dev: boolean;
  stage: string;
}): string | undefined {
  if (dev) return "http://localhost:3333";
  if (stage === "qa") return "https://payroll.qa.testglobal.net";
  if (stage === "production") return "https://payroll.safeguardglobal.com";
  return undefined;
}
