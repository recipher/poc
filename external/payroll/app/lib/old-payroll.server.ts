import { Resource } from "sst";

/**
 * Where the application Payroll replaces is served on this stage (ADR 0041),
 * from its link. Undefined on a stage without one.
 */
export function oldPayrollUrl(): string | undefined {
  return ("OldPayroll" in Resource && Resource.OldPayroll.url) || undefined;
}
