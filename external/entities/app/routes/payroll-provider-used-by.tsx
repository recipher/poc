import { BuildingOffice2Icon } from "@heroicons/react/20/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { EmptyState } from "@poc/ui/components/empty-state";
import { Link } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { payrollProviderListSearchOf } from "../lib/payroll-provider-search";

import type { Route } from "./+types/payroll-provider-used-by";

/**
 * What uses the Payroll provider: the Legal Entities it runs, the open
 * ones, or, with the list's Show archived, the Archived ones too. Its page
 * 404s for an unknown id first.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const { archived } = payrollProviderListSearchOf(url.search);
  return context
    .get(entitiesDataContext)
    .listPayrollProviderUsedBy(params.id, { archived });
}

/**
 * A Payroll provider's Used by tab, at its page's own address: the Legal
 * Entities it runs, by legal name, each linking to its page, which keeps
 * none of this section's query, an Archived one badged; or its empty
 * state, when nothing uses it.
 */
export default function PayrollProviderUsedBy({
  loaderData,
}: Route.ComponentProps) {
  const { legalEntities } = loaderData;
  if (legalEntities.length === 0) {
    return (
      <EmptyState icon={BuildingOffice2Icon}>
        No legal entity or pay group uses this payroll provider yet.
      </EmptyState>
    );
  }
  return (
    <ul aria-label="Legal entities" className="flex flex-col divide-y">
      {legalEntities.map((legalEntity) => (
        <li key={legalEntity.id} className="flex items-center gap-2 py-2">
          <Link to={`/entities/${legalEntity.id}`} className="underline">
            {legalEntity.legalName}
          </Link>
          {legalEntity.archived && <ArchivedBadge />}
        </li>
      ))}
    </ul>
  );
}
