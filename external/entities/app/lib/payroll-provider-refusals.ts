export type PayrollProviderRefusal =
  "payrollProviderArchived" | "payrollProviderUnavailable";

const payrollProviderRefusals = {
  payrollProviderArchived: "That payroll provider is archived now",
  payrollProviderUnavailable: "That payroll provider is no longer available",
} as const satisfies Record<PayrollProviderRefusal, string>;

export function payrollProviderRefused<Field extends string>(
  field: Field,
  refusal: PayrollProviderRefusal,
) {
  return { [field]: payrollProviderRefusals[refusal] } as Record<Field, string>;
}
