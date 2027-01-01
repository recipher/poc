import { invalidIn } from "@poc/ui/react-router";
import { requireLegalEntityManager } from "../lib/legal-entity-access.server";
import { LegalEntityNotFound } from "../components/not-found";
import { PayGroupForm } from "../components/pay-group-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { milestoneSetKindOf } from "../lib/pay-group-milestone-sets";
import { openLegalEntity, savePayGroup } from "../data/pay-group-save.server";
import { toastSaveUnlessArchived } from "../lib/submission-toast";

import type { Route } from "./+types/pay-group-new";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireLegalEntityManager(context, params.id);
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

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireLegalEntityManager(context, params.id, { mutation: true });
  const entities = context.get(entitiesDataContext);
  return savePayGroup(
    { request, url, legalEntityId: params.id, entities },
    (input) => entities.addPayGroup(params.id, input),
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
        ? `Add a Pay group to ${loaderData.legalEntity.legalName}`
        : "Legal Entities",
    },
  ];
}

export default function PayGroupNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { legalEntity, payrollProviders, milestoneSets, milestoneSetKind } =
    loaderData;
  return (
    <PayGroupForm
      title={`Add a Pay group to ${legalEntity.legalName}`}
      invalid={invalidIn(actionData)}
      legalEntityId={legalEntity.id}
      country={legalEntity.country}
      payrollProviders={payrollProviders}
      milestoneSets={milestoneSets}
      milestoneSetKind={milestoneSetKind}
    />
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
