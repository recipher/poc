import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { OperationsTeamForm } from "../components/operations-team-form";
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
import { invalidIn, toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/operations-team-details";

/**
 * The Operations team to edit, and how many Legal Entities it operates, for
 * the warning a new Country or Region shows: Not found for an unknown id,
 * as its page is.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [operationsTeam, usedBy] = await Promise.all([
    entities.findOperationsTeam(params.id),
    entities.listOperationsTeamUsedBy(params.id),
  ]);
  if (!operationsTeam) throw data(null, { status: 404 });
  return { operationsTeam, legalEntities: usedBy.length };
}

/**
 * Saves the Operations team the form submitted, then shows its page again,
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
  const edited = await context
    .get(entitiesDataContext)
    .editOperationsTeam(params.id, parsed.data);
  if (!edited.ok) {
    if (edited.failure === "notFound") throw data(null, { status: 404 });
    return invalid({
      operationsTeamName: operationsTeamNameTaken(edited.holder),
    });
  }
  return redirect(operationsTeamPageOf(url, params.id));
}

/**
 * Says it saved the Operations team once it's saved, or keeps the form as
 * it was, with an error toast, if the save fails.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, "operationsTeamName");
}

/**
 * The Operations team's Details tab: its fields, filled in, to change,
 * warning how many Legal Entities it operates once its Country or Region
 * changes. Cancel goes back to the list.
 */
export default function OperationsTeamDetails({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { operationsTeam, legalEntities } = loaderData;
  const search = useOperationsTeamSearch();

  return (
    <OperationsTeamForm
      // A save starts the form again from what was saved.
      key={JSON.stringify(operationsTeam)}
      operationsTeam={operationsTeam}
      legalEntities={legalEntities}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: "/teams", search }}
    />
  );
}
