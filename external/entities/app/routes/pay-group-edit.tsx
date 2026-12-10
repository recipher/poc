import { data, redirect } from "react-router";

import { LegalEntityNotFound } from "../components/legal-entity-not-found";
import { PayGroupForm } from "../components/pay-group-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { payGroupsTabOf, savePayGroup } from "../data/pay-group-save.server";
import { useListSearch } from "../lib/search";
import {
  invalidIn,
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/pay-group-edit";

/**
 * The Legal Entity's Pay group to edit, Archived or not. An Archived Legal
 * Entity is read-only, so this shows its page. Not found for an unknown or
 * malformed id, or another Legal Entity's Pay group.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const [legalEntity, payGroup] = await Promise.all([
    entities.findLegalEntity(params.id),
    entities.findPayGroup(params.id, params.payGroupId),
  ]);
  if (!legalEntity || !payGroup) throw data(null, { status: 404 });
  if (legalEntity.archived) {
    throw redirect(payGroupsTabOf(url, legalEntity.id));
  }
  return { payGroup };
}

/**
 * Saves the Pay group the form submitted, every field but whose it is,
 * then goes to the Legal Entity's Pay groups tab, keeping the list's search
 * (`savePayGroup`).
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  const entities = context.get(entitiesDataContext);
  return savePayGroup(
    { request, url, legalEntityId: params.id, entities },
    (input) => entities.editPayGroup(params.id, params.payGroupId, input),
  );
}

/**
 * Says it saved the Pay group once it's saved, or keeps the form as it
 * was, with an error toast, if the save fails unexpectedly. If the Legal
 * Entity was Archived since the form opened, shows its page, with an error
 * toast; what was typed is lost.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const saved = await toastSubmission(serverAction, request);
  if (saved && "archivedLegalName" in saved) {
    return leaveUnsaved(
      `Couldn’t save ${saved.archivedLegalName}: it was archived by someone else`,
      saved.page,
    );
  }
  return saved;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData ? `Edit ${loaderData.payGroup.name}` : "Legal Entities",
    },
  ];
}

/**
 * The Pay group's fields, filled in, to change, beside the list, in place
 * of the Legal Entity's page. Cancel goes back to its page.
 */
export default function PayGroupEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { payGroup } = loaderData;
  const search = useListSearch();
  useLeaveUnsaved();

  return (
    <PayGroupForm
      title={`Edit ${payGroup.name}`}
      payGroup={payGroup}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: `/entities/${payGroup.legalEntityId}`, search }}
    />
  );
}

/** An unknown Legal Entity or Pay group: not found, beside the list. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
