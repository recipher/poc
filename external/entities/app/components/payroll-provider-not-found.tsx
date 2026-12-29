import {
  payrollProvidersPath,
  usePayrollProviderSearch,
} from "../lib/payroll-provider-search";
import { BackToList, NotFoundBesideList } from "./beside-list";

/** Back to the Payroll providers list, keeping its search. */
export function BackToPayrollProviders() {
  const search = usePayrollProviderSearch();
  return (
    <BackToList
      to={{ pathname: payrollProvidersPath, search }}
      label="All payroll providers"
    />
  );
}

/** A route's error boundary for an unknown Payroll provider. */
export function PayrollProviderNotFound({ error }: { error: unknown }) {
  return (
    <NotFoundBesideList
      error={error}
      back={<BackToPayrollProviders />}
      heading="Payroll provider not found"
      hint="Pick a payroll provider from the list."
    />
  );
}
