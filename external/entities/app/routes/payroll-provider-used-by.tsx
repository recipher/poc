import { BuildingOffice2Icon } from "@heroicons/react/20/solid";
import { EmptyState } from "@poc/ui/components/empty-state";

/**
 * A Payroll provider's Used by tab, at its page's own address: the Legal
 * Entities and Pay groups whose Payroll provider it is. Nothing can use one
 * yet, so it shows its empty state until Legal Entities and Pay groups
 * choose theirs, which gives it a loader and a list.
 */
export default function PayrollProviderUsedBy() {
  return (
    <EmptyState icon={BuildingOffice2Icon}>
      No legal entity or pay group uses this payroll provider yet.
    </EmptyState>
  );
}
