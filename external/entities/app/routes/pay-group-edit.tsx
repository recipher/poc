import { invalidIn } from "@poc/ui/react-router";
import { data } from "react-router";

import { requireLegalEntityManager } from "../lib/legal-entity-access.server";
import { LegalEntityNotFound } from "../components/not-found";
import { PayGroupForm } from "../components/pay-group-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { milestoneSetKindOf } from "../lib/pay-group-milestone-sets";
import { openLegalEntity, savePayGroup } from "../data/pay-group-save.server";
import { toastSaveUnlessArchived } from "../lib/submission-toast";

import type { Route } from "./+types/pay-group-edit";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireLegalEntityManager(context, params.id);
  const entities = context.get(entitiesDataContext);
  const [legalEntity, payGroup, payrollProviders, structure] =
    await Promise.all([
      entities.findLegalEntity(params.id),
      entities.findPayGroup(params.id, params.payGroupId),
      entities.listPayrollProviders(),
      entities.findPayGroupStructure(params.payGroupId),
    ]);
  if (!payGroup) throw data(null, { status: 404 });
  const { country, belongsTo } = openLegalEntity(url, legalEntity);
  const milestoneSetKind = milestoneSetKindOf(belongsTo?.id ?? null);
  return {
    payGroup,
    country,
    payrollProviders: payrollProviders.filter(
      ({ id, archived }) => !archived || id === payGroup.payrollProviderId,
    ),
    milestoneSets: await entities.listMilestoneSetChoices({
      kind: milestoneSetKind,
      keep: [payGroup.milestoneSetId],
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
  return savePayGroup(
    {
      request,
      url,
      legalEntityId: params.id,
      payGroupId: params.payGroupId,
      entities,
    },
    (input) => entities.editPayGroup(params.id, params.payGroupId, input),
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
      title: loaderData ? `Edit ${loaderData.payGroup.name}` : "Legal Entities",
    },
  ];
}

export default function PayGroupEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const {
    payGroup,
    country,
    payrollProviders,
    milestoneSets,
    milestoneSetKind,
    structure,
  } = loaderData;
  return (
    <PayGroupForm
      title={`Edit ${payGroup.name}`}
      payGroup={payGroup}
      invalid={invalidIn(actionData)}
      legalEntityId={payGroup.legalEntityId}
      country={country}
      payrollProviders={payrollProviders}
      milestoneSets={milestoneSets}
      milestoneSetKind={milestoneSetKind}
      structure={structure}
    />
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
