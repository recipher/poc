import { BuildingOffice2Icon } from "@heroicons/react/20/solid";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { EmptyState } from "@poc/ui/components/empty-state";
import { Link } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import type { PayGroupUser } from "../data/payroll-provider-use.server";
import { payGroupAnchor } from "../lib/pay-groups";
import { payrollProviderListSearchOf } from "../lib/payroll-provider-search";

import type { Route } from "./+types/payroll-provider-used-by";

/**
 * What uses the Payroll provider: the Legal Entities it runs, each with its
 * Pay groups it runs, and the Pay groups of other Legal Entities that name
 * it, the open ones, or, with the list's Show archived, the Archived ones
 * too. Its page 404s for an unknown id first.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const { archived } = payrollProviderListSearchOf(url.search);
  return context
    .get(entitiesDataContext)
    .listPayrollProviderUsedBy(params.id, { archived });
}

/**
 * A link to a Pay group's row on its Legal Entity's Pay groups tab, which
 * keeps none of this section's query, badged when Archived.
 */
function PayGroupLink({
  legalEntityId,
  payGroup,
}: {
  legalEntityId: string;
  payGroup: PayGroupUser;
}) {
  return (
    <>
      <Link
        to={{
          pathname: `/entities/${legalEntityId}`,
          hash: payGroupAnchor(payGroup.id),
        }}
        className="underline"
      >
        {payGroup.name}
      </Link>
      {payGroup.archived && <ArchivedBadge />}
    </>
  );
}

/**
 * A Payroll provider's Used by tab, at its page's own address: the Legal
 * Entities it runs, by legal name, each linking to its page, which keeps
 * none of this section's query, with its Pay groups whose provider it is
 * (ADR 0050) below it, each linking to its row; then, under "Overrides",
 * the Pay groups that name it while their Legal Entity's is another, each
 * with its Legal Entity's name. Archived ones are badged. Its empty state
 * shows when nothing uses it.
 */
export default function PayrollProviderUsedBy({
  loaderData,
}: Route.ComponentProps) {
  const { legalEntities, overrides } = loaderData;
  if (legalEntities.length === 0 && overrides.length === 0) {
    return (
      <EmptyState icon={BuildingOffice2Icon}>
        No legal entity or pay group uses this payroll provider yet.
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {legalEntities.length > 0 && (
        <ul aria-label="Legal entities" className="flex flex-col divide-y">
          {legalEntities.map((legalEntity) => (
            <li key={legalEntity.id} className="flex flex-col gap-1 py-2">
              <span data-legal-entity className="flex items-center gap-2">
                <Link to={`/entities/${legalEntity.id}`} className="underline">
                  {legalEntity.legalName}
                </Link>
                {legalEntity.archived && <ArchivedBadge />}
              </span>
              {legalEntity.payGroups.length > 0 && (
                <ul
                  aria-label={`${legalEntity.legalName}’s pay groups`}
                  className="flex flex-col gap-1 pl-4 text-sm"
                >
                  {legalEntity.payGroups.map((payGroup) => (
                    <li key={payGroup.id} className="flex items-center gap-2">
                      <PayGroupLink
                        legalEntityId={legalEntity.id}
                        payGroup={payGroup}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      {overrides.length > 0 && (
        <section
          aria-labelledby="payroll-provider-overrides"
          className="flex flex-col gap-2"
        >
          <h3
            id="payroll-provider-overrides"
            className="text-sm font-medium text-muted-foreground"
          >
            Overrides
          </h3>
          <ul aria-label="Overrides" className="flex flex-col divide-y">
            {overrides.map((payGroup) => (
              <li key={payGroup.id} className="flex items-center gap-2 py-2">
                <PayGroupLink
                  legalEntityId={payGroup.legalEntity.id}
                  payGroup={payGroup}
                />
                <span className="text-sm text-muted-foreground">
                  {payGroup.legalEntity.legalName}
                </span>
                {payGroup.legalEntity.archived && <ArchivedBadge />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
