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

import type { Route } from "./+types/pay-group-new";

/**
 * The Legal Entity to add a Pay group to. An Archived one is read-only, so
 * this shows its page. Not found for an unknown or malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const legalEntity = await context
    .get(entitiesDataContext)
    .findLegalEntity(params.id);
  if (!legalEntity) throw data(null, { status: 404 });
  if (legalEntity.archived) {
    throw redirect(payGroupsTabOf(url, legalEntity.id));
  }
  return { legalEntity };
}

/**
 * Adds the Pay group the form submitted to the Legal Entity, then goes to
 * its Pay groups tab, keeping the list's search (`savePayGroup`).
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
    (input) => entities.addPayGroup(params.id, input),
  );
}

/**
 * Says it added the Pay group once it's saved, or keeps the form as it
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
      title: loaderData
        ? `Add a pay group to ${loaderData.legalEntity.legalName}`
        : "Legal Entities",
    },
  ];
}

/**
 * A blank Pay group to add to the Legal Entity, beside the list, in place
 * of its page. Cancel goes back to its page.
 */
export default function PayGroupNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { legalEntity } = loaderData;
  const search = useListSearch();
  useLeaveUnsaved();

  return (
    <PayGroupForm
      title={`Add a pay group to ${legalEntity.legalName}`}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: `/entities/${legalEntity.id}`, search }}
    />
  );
}

/** An unknown Legal Entity: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
