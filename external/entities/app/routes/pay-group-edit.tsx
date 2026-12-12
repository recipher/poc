import { data } from "react-router";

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

import type { Route } from "./+types/pay-group-edit";

/**
 * The Legal Entity's Pay group to edit, Archived or not, its Legal
 * Entity's Country, what its Schedules make of the form (whether its Pay
 * frequency and Period start are fixed, and how many Drafts changing them
 * discards), and the Payroll providers it may name as its own: the
 * open ones, and its own, if that's Archived, so a save that doesn't
 * change it keeps it, and the Milestone sets of its Legal Entity's kind
 * likewise. An Archived Legal Entity is read-only, so this shows its
 * page. Not found for an unknown or malformed id, or another Legal
 * Entity's Pay group.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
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
  await requireAdministratorToWrite(context);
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

/**
 * Says it saved the Pay group once it's saved, or keeps the form as it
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
      title: loaderData ? `Edit ${loaderData.payGroup.name}` : "Legal Entities",
    },
  ];
}

/** The Pay group's fields, filled in, to change. */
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

/** An unknown Legal Entity or Pay group: not found, beside the list. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
