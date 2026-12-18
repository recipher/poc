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

import type { Route } from "./+types/supplementary-cycle-edit";

/**
 * The Legal Entity's Pay group's Supplementary cycle to edit, what its own
 * Schedules make of the form (whether its Pay frequency and Period start
 * are fixed, and how many Drafts changing them discards, ADR 0060 per
 * Cycle), and the Milestone sets of its Legal Entity's kind it may name:
 * the open ones, and its own, if that's Archived. An Archived Legal
 * Entity is read-only, so this shows its page, and an Archived Pay group
 * or cycle its Supplementary cycles tab. Not found for an unknown or
 * malformed id, or another Legal Entity's Pay group, or another Pay
 * group's cycle.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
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

/**
 * Saves the Supplementary cycle the form submitted, then goes to the Legal
 * Entity's Supplementary cycles tab, keeping the list's search
 * (`saveSupplementaryCycle`).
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

/**
 * Says it saved the cycle once it's saved, or keeps the form as it was,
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
    { title: loaderData ? `Edit ${loaderData.cycle.name}` : "Legal Entities" },
  ];
}

/** The Supplementary cycle's fields, filled in, to change. */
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

/** An unknown Legal Entity, Pay group or cycle: not found, beside the list. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
