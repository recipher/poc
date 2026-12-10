/**
 * Why a record's newly chosen Payroll provider is refused, as its form
 * says it: it's been Archived since the form opened, or it's gone.
 */
export const payrollProviderRefusals = {
  payrollProviderArchived: "That payroll provider is archived now",
  payrollProviderUnavailable: "That payroll provider is no longer available",
} as const;
