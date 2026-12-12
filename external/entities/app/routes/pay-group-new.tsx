import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/administrator.server";
import { LegalEntityNotFound } from "../components/legal-entity-not-found";
import { PayGroupForm } from "../components/pay-group-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { milestoneSetKindOf } from "../lib/pay-group-milestone-sets";
import { openLegalEntity, savePayGroup } from "../data/pay-group-save.server";
import { invalidIn, toastSaveUnlessArchived } from "../lib/submission-toast";

import type { Route } from "./+types/pay-group-new";

/**
 * The Legal Entity to add a Pay group to, the open Payroll providers the
 * Pay group may name as its own, and the open Milestone sets of its
 * Legal Entity's kind it may name. An Archived Legal Entity is
 * read-only, so this shows its page. Not found for an unknown or
 * malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [found, payrollProviders] = await Promise.all([
    entities.findLegalEntity(params.id),
    entities.listPayrollProviders(),
  ]);
  const legalEntity = openLegalEntity(url, found);
  const milestoneSetKind = milestoneSetKindOf(
    legalEntity.belongsTo?.id ?? null,
  );
  return {
    legalEntity,
    payrollProviders: payrollProviders.filter(({ archived }) => !archived),
    milestoneSets: await entities.listMilestoneSetChoices({
      kind: milestoneSetKind,
    }),
    milestoneSetKind,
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
  await requireAdministratorToWrite(context);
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
  return toastSaveUnlessArchived(serverAction, request, "payGroupName");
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
  const { legalEntity, payrollProviders, milestoneSets, milestoneSetKind } =
    loaderData;
  return (
    <PayGroupForm
      title={`Add a pay group to ${legalEntity.legalName}`}
      invalid={invalidIn(actionData)}
      legalEntityId={legalEntity.id}
      country={legalEntity.country}
      payrollProviders={payrollProviders}
      milestoneSets={milestoneSets}
      milestoneSetKind={milestoneSetKind}
    />
  );
}

/** An unknown Legal Entity: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
