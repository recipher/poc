import { InformationCircleIcon } from "@heroicons/react/16/solid";
import { Alert, AlertTitle } from "@poc/ui/components/alert";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Flag } from "@poc/ui/components/flag";
import { Link, redirect } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { operationsTeamOf } from "../lib/operations-team.server";
import {
  keepOperationsTeamSearch,
  operationsTeamsPath,
} from "../lib/operations-team-search";
import { operatesLegalEntities } from "../lib/operations-teams";
import { legalEntitiesPath } from "../lib/search";
import { entitiesDataContext } from "../data/legal-entities.server";

import type { Route } from "./+types/operations-team-used-by";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const { kind } = await operationsTeamOf(context, params.id);
  if (!operatesLegalEntities(kind)) {
    throw redirect(
      `${operationsTeamsPath}/${params.id}/members${keepOperationsTeamSearch(url.search)}`,
    );
  }
  return {
    legalEntities: await context
      .get(entitiesDataContext)
      .listOperationsTeamUsedBy(params.id),
  };
}

export default function OperationsTeamUsedBy({
  loaderData,
}: Route.ComponentProps) {
  const { legalEntities } = loaderData;
  if (legalEntities.length === 0) {
    return (
      <Alert role="note" className="border-0 bg-transparent px-0">
        <InformationCircleIcon aria-hidden className="size-4" />
        <AlertTitle>
          This Operations team operates no Legal Entity yet.
        </AlertTitle>
      </Alert>
    );
  }
  return (
    <ul aria-label="Legal Entities" className="flex flex-col divide-y">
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
