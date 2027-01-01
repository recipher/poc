import { invalidIn } from "@poc/ui/react-router";
import { data, redirect } from "react-router";

import { requireLegalEntityManager } from "../lib/legal-entity-access.server";
import { LegalEntityNotFound } from "../components/not-found";
import { SupplementaryCycleForm } from "../components/supplementary-cycle-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { openLegalEntity } from "../data/pay-group-save.server";
import {
  saveSupplementaryCycle,
  supplementaryCyclesTabIn,
} from "../data/supplementary-cycle-save.server";
import { milestoneSetKindOf } from "../lib/pay-group-milestone-sets";
import { toastSaveUnlessArchived } from "../lib/submission-toast";

import type { Route } from "./+types/supplementary-cycle-new";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireLegalEntityManager(context, params.id);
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

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireLegalEntityManager(context, params.id, { mutation: true });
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
        ? `Add a Supplementary cycle to ${loaderData.payGroupName}`
        : "Legal Entities",
    },
  ];
}

export default function SupplementaryCycleNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { legalEntityId, payGroupName, milestoneSets, milestoneSetKind } =
    loaderData;
  return (
    <SupplementaryCycleForm
      title={`Add a Supplementary cycle to ${payGroupName}`}
      invalid={invalidIn(actionData)}
      legalEntityId={legalEntityId}
      payGroupName={payGroupName}
      milestoneSets={milestoneSets}
      milestoneSetKind={milestoneSetKind}
    />
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
