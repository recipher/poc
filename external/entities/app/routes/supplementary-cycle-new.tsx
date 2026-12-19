import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { LegalEntityNotFound } from "../components/legal-entity-not-found";
import { SupplementaryCycleForm } from "../components/supplementary-cycle-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { openLegalEntity } from "../data/pay-group-save.server";
import {
  saveSupplementaryCycle,
  supplementaryCyclesTabIn,
} from "../data/supplementary-cycle-save.server";
import { milestoneSetKindOf } from "../lib/pay-group-milestone-sets";
import { invalidIn, toastSaveUnlessArchived } from "../lib/submission-toast";

import type { Route } from "./+types/supplementary-cycle-new";

/**
 * The Legal Entity's Pay group to add a Supplementary cycle to, and the
 * open Milestone sets of its Legal Entity's kind it may name. An Archived
 * Legal Entity is read-only, so this shows its page, and an Archived Pay
 * group its Supplementary cycles tab. Not found for an unknown or
 * malformed id, or another Legal Entity's Pay group.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [found, payGroup] = await Promise.all([
    entities.findLegalEntity(params.id),
    entities.findPayGroup(params.id, params.payGroupId),
  ]);
  if (!payGroup) throw data(null, { status: 404 });
  const legalEntity = openLegalEntity(url, found);
  if (payGroup.archived)
    throw redirect(supplementaryCyclesTabIn(url, legalEntity.id));
  const milestoneSetKind = milestoneSetKindOf(
    legalEntity.belongsTo?.id ?? null,
  );
  return {
    legalEntityId: legalEntity.id,
    payGroupName: payGroup.name,
    milestoneSets: await entities.listMilestoneSetChoices({
      kind: milestoneSetKind,
    }),
    milestoneSetKind,
  };
}

/**
 * Adds the Supplementary cycle the form submitted to the Pay group, then
 * goes to the Legal Entity's Supplementary cycles tab, keeping the list's
 * search (`saveSupplementaryCycle`).
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const entities = context.get(entitiesDataContext);
  return saveSupplementaryCycle(
    {
      request,
      url,
      legalEntityId: params.id,
      payGroupId: params.payGroupId,
      entities,
    },
    (input) =>
      entities.addSupplementaryCycle(params.id, params.payGroupId, input),
  );
}

/**
 * Says it added the cycle once it's saved, or keeps the form as it was,
 * with an error toast, if the save fails unexpectedly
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
        ? `Add a supplementary cycle to ${loaderData.payGroupName}`
        : "Legal Entities",
    },
  ];
}

/** A blank Supplementary cycle to add to the Pay group. */
export default function SupplementaryCycleNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { legalEntityId, payGroupName, milestoneSets, milestoneSetKind } =
    loaderData;
  return (
    <SupplementaryCycleForm
      title={`Add a supplementary cycle to ${payGroupName}`}
      invalid={invalidIn(actionData)}
      legalEntityId={legalEntityId}
      payGroupName={payGroupName}
      milestoneSets={milestoneSets}
      milestoneSetKind={milestoneSetKind}
    />
  );
}

/** An unknown Legal Entity or Pay group: not found, beside the list. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
