import { LegalEntityNotFound } from "../components/legal-entity-not-found";
import { PayGroupForm } from "../components/pay-group-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { openLegalEntity, savePayGroup } from "../data/pay-group-save.server";
import { invalidIn, toastSaveUnlessArchived } from "../lib/submission-toast";

import type { Route } from "./+types/pay-group-new";

/**
 * The Legal Entity to add a Pay group to, and the open Payroll providers
 * the Pay group may name as its own. An Archived Legal Entity is
 * read-only, so this shows its page. Not found for an unknown or
 * malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  const entities = context.get(entitiesDataContext);
  const [legalEntity, payrollProviders] = await Promise.all([
    entities.findLegalEntity(params.id),
    entities.listPayrollProviders(),
  ]);
  return {
    legalEntity: openLegalEntity(url, legalEntity),
    payrollProviders: payrollProviders.filter(({ archived }) => !archived),
  };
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
 * was, with an error toast, if the save fails unexpectedly
 * (`toastSaveUnlessArchived`).
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSaveUnlessArchived(serverAction, request);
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

/** A blank Pay group to add to the Legal Entity. */
export default function PayGroupNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { legalEntity, payrollProviders } = loaderData;
  return (
    <PayGroupForm
      title={`Add a pay group to ${legalEntity.legalName}`}
      invalid={invalidIn(actionData)}
      legalEntityId={legalEntity.id}
      country={legalEntity.country}
      payrollProviders={payrollProviders}
    />
  );
}

/** An unknown Legal Entity: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
