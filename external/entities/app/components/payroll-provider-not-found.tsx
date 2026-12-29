import {
  payrollProvidersPath,
  usePayrollProviderSearch,
} from "../lib/payroll-provider-search";
import { BackToList, NotFoundBesideList } from "./beside-list";

export function BackToPayrollProviders() {
  const search = usePayrollProviderSearch();
  return (
    <BackToList
      to={{ pathname: payrollProvidersPath, search }}
      label="All payroll providers"
    />
  );
}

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
