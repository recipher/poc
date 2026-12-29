import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Badge } from "@poc/ui/components/badge";
import { Flag } from "@poc/ui/components/flag";
import { Link } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import type { PayGroupUser } from "../data/payroll-provider-use.server";
import { payGroupAnchor } from "../lib/pay-groups";
import { payrollProviderListSearchOf } from "../lib/payroll-provider-search";
import { legalEntitiesPath } from "../lib/search";

import type { Route } from "./+types/payroll-provider-used-by";

/**
 * What uses the Payroll provider: the Legal Entities it runs, or with a Pay
 * group that names it, each with its Pay groups it runs, the open ones, or, with the list's Show archived, the Archived ones
 * too. Its page 404s for an unknown id first.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const { archived } = payrollProviderListSearchOf(url.search);
  return context
    .get(entitiesDataContext)
    .listPayrollProviderUsedBy(params.id, { archived });
}

/**
 * A link to a Pay group's row on its Legal Entity's Pay groups tab, which
 * keeps none of this section's query, badged when it's an override or
 * Archived.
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
          pathname: `${legalEntitiesPath}/${legalEntityId}`,
          hash: payGroupAnchor(payGroup.id),
        }}
        className="underline"
      >
        {payGroup.name}
      </Link>
      {payGroup.override && <Badge variant="secondary">Override</Badge>}
      {payGroup.archived && <ArchivedBadge />}
    </>
  );
}

/**
 * A Payroll provider's Used by tab, at its page's own address: a row per
 * Legal Entity it runs, or with a Pay group that names it, by legal name,
 * its flag and name linking to its page, which keeps none of this
 * section's query, beside its Pay groups whose provider it is (ADR 0050),
 * on one line, each linking to its row, a Pay group that names it while
 * its Legal Entity's is another badged Override. Archived ones are badged.
 * A note says so when nothing uses it.
 */
export default function PayrollProviderUsedBy({
  loaderData,
}: Route.ComponentProps) {
  const { legalEntities } = loaderData;
  if (legalEntities.length === 0) {
    return (
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>
          No legal entity or pay group uses this payroll provider yet.
        </AlertTitle>
      </Alert>
    );
  }
  return (
    <ul aria-label="Legal entities" className="flex flex-col divide-y">
      {legalEntities.map((legalEntity) => (
        <li
          key={legalEntity.id}
          className="grid grid-cols-1 gap-x-4 gap-y-1 py-2 sm:grid-cols-2 sm:items-center"
        >
          <span data-legal-entity className="flex min-w-0 items-center gap-2">
            <Flag
              country={legalEntity.country}
              decorative
              className="h-4 w-auto shrink-0"
            />
            <Link
              to={`${legalEntitiesPath}/${legalEntity.id}`}
              className="truncate"
            >
              {legalEntity.legalName}
            </Link>
            {legalEntity.archived && <ArchivedBadge />}
          </span>
          {legalEntity.payGroups.length > 0 && (
            <ul
              aria-label={`${legalEntity.legalName}’s pay groups`}
              className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm [&>li+li]:before:text-muted-foreground [&>li+li]:before:content-['·']"
            >
              {legalEntity.payGroups.map((payGroup) => (
                <li key={payGroup.id} className="flex items-center gap-1.5">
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
  );
}
