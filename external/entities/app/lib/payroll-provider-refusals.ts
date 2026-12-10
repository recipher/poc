/**
 * Why a record can't newly choose the Payroll provider it names: it's
 * Archived (`payrollProviderArchived`), or there's no such Payroll provider
 * (`payrollProviderUnavailable`).
 */
export type PayrollProviderRefusal =
  "payrollProviderArchived" | "payrollProviderUnavailable";

/**
 * Why a record's newly chosen Payroll provider is refused, as its form
 * says it: it's been Archived since the form opened, or it's gone.
 */
const payrollProviderRefusals = {
  payrollProviderArchived: "That payroll provider is archived now",
  payrollProviderUnavailable: "That payroll provider is no longer available",
} as const satisfies Record<PayrollProviderRefusal, string>;

/**
 * A refused Payroll provider as its form's error on `field`, the field
 * that chose it: `payrollProviderId` on a Legal Entity's form,
 * `payGroupPayrollProviderId` on a Pay group's.
 */
export function payrollProviderRefused<Field extends string>(
  field: Field,
  refusal: PayrollProviderRefusal,
) {
  return { [field]: payrollProviderRefusals[refusal] } as Record<Field, string>;
}
