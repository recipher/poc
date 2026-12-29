import type { PayGroupInput } from "../data/pay-group-input.server";

export const monthlyPayGroup: PayGroupInput = {
  name: "Monthly",
  frequency: "monthly",
  periodStart: null,
  rule: { kind: "last-day" },
  payrollProviderId: null,
  milestoneSetId: null,
};
