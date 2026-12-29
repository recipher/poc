import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Flag } from "@poc/ui/components/flag";
import { Link } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { legalEntitiesPath } from "../lib/search";
import { entitiesDataContext } from "../data/legal-entities.server";

import type { Route } from "./+types/operations-team-used-by";

/**
 * The Legal Entities the Operations team operates now, Archived ones too.
 * Its page 404s for an unknown id first.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  return {
    legalEntities: await context
      .get(entitiesDataContext)
      .listOperationsTeamUsedBy(params.id),
  };
}

/**
 * An Operations team's Used by tab, at its page's own address: a row per
 * Legal Entity it operates now, by legal name, its flag and name linking to its page, Archived ones
 * badged. Every Pay group of each follows it. A note says so when it
 * operates none.
 */
export default function OperationsTeamUsedBy({
  loaderData,
}: Route.ComponentProps) {
  const { legalEntities } = loaderData;
  if (legalEntities.length === 0) {
    return (
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>
          This operations team operates no legal entity yet.
        </AlertTitle>
      </Alert>
    );
  }
  return (
    <ul aria-label="Legal entities" className="flex flex-col divide-y">
      {legalEntities.map((legalEntity) => (
        <li key={legalEntity.id} className="flex items-center gap-2 py-2">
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
        </li>
      ))}
    </ul>
  );
}
