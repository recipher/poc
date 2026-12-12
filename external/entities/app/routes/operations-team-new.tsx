import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/administrator.server";
import { OperationsTeamForm } from "../components/operations-team-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { operationsTeamInput } from "../data/operations-team-input.server";
import {
  operationsTeamFields,
  operationsTeamNameTaken,
} from "../lib/operations-teams";
import { invalidIn, toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/operations-team-new";

/** Nothing, but only an Administrator may add an Operations team. */
export async function loader({ context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  return null;
}

/**
 * Adds the Operations team the form submitted, then goes to its page. A
 * form that doesn't validate, or whose name another team has, comes back
 * with each wrong field's error and what was typed.
 */
export async function action({ request, context }: Route.ActionArgs) {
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
  const added = await context
    .get(entitiesDataContext)
    .addOperationsTeam(parsed.data);
  if (!added.ok) {
    return invalid({
      operationsTeamName: operationsTeamNameTaken(added.holder),
    });
  }
  return redirect(`/settings/operations-teams/${added.value.id}`);
}

/**
 * Says it added the Operations team once it's saved, or keeps the form as
 * it was, with an error toast, if the save fails.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, "operationsTeamName");
}

export function meta() {
  return [{ title: "Add an operations team" }];
}

/** A blank Operations team to add. Cancel goes back to the list. */
export default function OperationsTeamNew({
  actionData,
}: Route.ComponentProps) {
  return (
    <OperationsTeamForm
      title="Add an operations team"
      invalid={invalidIn(actionData)}
      cancelTo="/settings"
    />
  );
}
