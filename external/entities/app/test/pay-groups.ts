import type { PayGroupInput } from "../data/pay-group-input.server";

/**
 * The commonest first Pay group, as Add a legal entity gives one: Monthly,
 * paid on the last day of the period, following its Legal Entity's Payroll
 * provider and the default Milestone set.
 */
export const monthlyPayGroup: PayGroupInput = {
  name: "Monthly",
  frequency: "monthly",
  periodStart: null,
  rule: { kind: "last-day" },
  payrollProviderId: null,
  milestoneSetId: null,
};
