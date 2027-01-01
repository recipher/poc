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

import type { Route } from "./+types/supplementary-cycle-edit";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireLegalEntityManager(context, params.id);
  const entities = context.get(entitiesDataContext);
  const [found, payGroup, cycle, structure] = await Promise.all([
    entities.findLegalEntity(params.id),
    entities.findPayGroup(params.id, params.payGroupId),
    entities.findSupplementaryCycle(
      params.id,
      params.payGroupId,
      params.cycleId,
    ),
    entities.findSupplementaryCycleStructure(params.cycleId),
  ]);
  if (!payGroup || !cycle) throw data(null, { status: 404 });
  const legalEntity = openLegalEntity(url, found);
  if (payGroup.archived || cycle.archived) {
    throw redirect(supplementaryCyclesTabIn(url, legalEntity.id));
  }
  const milestoneSetKind = milestoneSetKindOf(
    legalEntity.belongsTo?.id ?? null,
  );
  return {
    legalEntityId: legalEntity.id,
    payGroupName: payGroup.name,
    cycle,
    milestoneSets: await entities.listMilestoneSetChoices({
      kind: milestoneSetKind,
      keep: [cycle.milestoneSetId],
    }),
    milestoneSetKind,
    structure,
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
      cycleId: params.cycleId,
      entities,
    },
    (input) =>
      entities.editSupplementaryCycle(
        params.id,
        params.payGroupId,
        params.cycleId,
        input,
      ),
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
    { title: loaderData ? `Edit ${loaderData.cycle.name}` : "Legal Entities" },
  ];
}

export default function SupplementaryCycleEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const {
    legalEntityId,
    payGroupName,
    cycle,
    milestoneSets,
    milestoneSetKind,
    structure,
  } = loaderData;
  return (
    <SupplementaryCycleForm
      title={`Edit ${cycle.name}`}
      cycle={cycle}
      invalid={invalidIn(actionData)}
      legalEntityId={legalEntityId}
      payGroupName={payGroupName}
      milestoneSets={milestoneSets}
      milestoneSetKind={milestoneSetKind}
      structure={structure}
    />
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
