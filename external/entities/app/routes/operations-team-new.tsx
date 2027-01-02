import { invalidIn, toastSubmission } from "@poc/ui/react-router";
import { redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { OperationsTeamForm } from "../components/operations-team-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { operationsTeamInput } from "../data/operations-team-input.server";
import { readForm } from "../lib/form-values.server";
import {
  operationsTeamListSearchOf,
  operationsTeamPageOf,
  operationsTeamsPath,
  useOperationsTeamSearch,
} from "../lib/operations-team-search";
import {
  operationsTeamFields,
  operationsTeamNameTaken,
} from "../lib/operations-teams";
import { recordToasts } from "../lib/record-toasts";

import type { Route } from "./+types/operations-team-new";

export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  return { country: operationsTeamListSearchOf(url.search).country };
}

export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const { values, invalid } = await readForm(request);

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
  return redirect(operationsTeamPageOf(url, added.value.id));
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, recordToasts);
}

export function meta() {
  return [{ title: "Add an Operations team" }];
}

export default function OperationsTeamNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = useOperationsTeamSearch();

  return (
    <OperationsTeamForm
      title="Add an Operations team"
      initial={loaderData}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: operationsTeamsPath, search }}
    />
  );
}
