import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { OperationsTeamForm } from "../components/operations-team-form";
import { OperationsTeamNotFound } from "../components/operations-team-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { operationsTeamInput } from "../data/operations-team-input.server";
import {
  operationsTeamPageOf,
  useOperationsTeamSearch,
} from "../lib/operations-team-search";
import {
  operationsTeamFields,
  operationsTeamNameTaken,
} from "../lib/operations-teams";
import {
  invalidIn,
  toastSaveUnlessArchived,
  useLeaveUnsaved,
  type ArchivedMeanwhile,
} from "../lib/submission-toast";

import type { Route } from "./+types/operations-team-edit";

/**
 * The Operations team to edit, and how many Legal Entities it operates, for
 * the warning a new Country or Region shows. An Archived one is read-only,
 * so its edit URL shows its page. Not found for an unknown or malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [operationsTeam, usedBy] = await Promise.all([
    entities.findOperationsTeam(params.id),
    entities.listOperationsTeamUsedBy(params.id),
  ]);
  if (!operationsTeam) throw data(null, { status: 404 });
  if (operationsTeam.archived) {
    throw redirect(operationsTeamPageOf(url, operationsTeam.id));
  }
  return { operationsTeam, legalEntities: usedBy.length };
}

/**
 * Saves the Operations team the form submitted, then goes to its page,
 * keeping the list's search. A form that doesn't validate, or whose name
 * another team has, comes back with each wrong field's error and what was
 * typed.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const parsed = operationsTeamInput.safeParse(values);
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

/**
 * Says it saved the Operations team once it's saved, or keeps the form as
 * it was, with an error toast, if the save fails unexpectedly
 * (`toastSaveUnlessArchived`).
 */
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

/**
 * The Operations team's fields, filled in, to change, beside the list,
 * warning how many Legal Entities it operates once its Country or Region
 * changes. Cancel goes back to its page.
 */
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
      cancelTo={{ pathname: `/teams/${operationsTeam.id}`, search }}
    />
  );
}

/** An unknown Operations team: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <OperationsTeamNotFound error={error} />;
}
