import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { OperationsTeamForm } from "../components/operations-team-form";
import { OperationsTeamNotFound } from "../components/operations-team-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { operationsTeamEdit } from "../data/operations-team-input.server";
import { readForm } from "../lib/form-values.server";
import {
  operationsTeamPageOf,
  operationsTeamsPath,
  useOperationsTeamSearch,
} from "../lib/operations-team-search";
import { operationsTeamInUseOf } from "../lib/operations-team.server";
import {
  operationsTeamFields,
  operationsTeamMessages,
  operationsTeamNameTaken,
} from "../lib/operations-teams";
import {
  invalidIn,
  toastSaveUnlessArchived,
  useLeaveUnsaved,
  type ArchivedMeanwhile,
} from "../lib/submission-toast";

import type { Route } from "./+types/operations-team-edit";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const { operationsTeam, legalEntities } = await operationsTeamInUseOf(
    context,
    params.id,
  );
  if (operationsTeam.archived) {
    throw redirect(operationsTeamPageOf(url, operationsTeam.id));
  }
  return { operationsTeam, legalEntities };
}

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const { values, invalid } = await readForm(request);

  const parsed = operationsTeamEdit.safeParse(values);
  if (!parsed.success) {
    return invalid(fieldErrors(parsed.error, operationsTeamFields));
  }
  const entities = context.get(entitiesDataContext);
  const edited = await entities.editOperationsTeam(params.id, parsed.data);
  if (!edited.ok) {
    switch (edited.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "nameTaken":
        return invalid({
          operationsTeamName: operationsTeamNameTaken(edited.holder),
        });
      case "fixedKind":
        return invalid({ kind: operationsTeamMessages.fixedKind });
      case "archived": {
        // Archived since the form opened: it's read-only now, so the
        // `clientAction` shows it as it is, saying why the edit wasn't saved.
        const operationsTeam = await entities.findOperationsTeam(params.id);
        return {
          archivedName: operationsTeam?.name ?? parsed.data.name,
          page: operationsTeamPageOf(url, params.id),
        } satisfies ArchivedMeanwhile;
      }
    }
  }
  return redirect(operationsTeamPageOf(url, params.id));
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSaveUnlessArchived(serverAction, request, "operationsTeamName");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Edit ${loaderData.operationsTeam.name}`
        : "Operations Teams",
    },
  ];
}

export default function OperationsTeamEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { operationsTeam, legalEntities } = loaderData;
  const search = useOperationsTeamSearch();
  useLeaveUnsaved();

  return (
    <OperationsTeamForm
      title={`Edit ${operationsTeam.name}`}
      operationsTeam={operationsTeam}
      legalEntities={legalEntities}
      invalid={invalidIn(actionData)}
      cancelTo={{
        pathname: `${operationsTeamsPath}/${operationsTeam.id}`,
        search,
      }}
    />
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <OperationsTeamNotFound error={error} />;
}
