import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { LegalEntityNotFound } from "../components/legal-entity-not-found";
import { SupplementaryCycleForm } from "../components/supplementary-cycle-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { payGroupInput } from "../data/pay-group-input.server";
import { openLegalEntity } from "../data/pay-group-save.server";
import { milestoneSetKindOf } from "../lib/pay-group-milestone-sets";
import { milestoneSetRefused } from "../lib/pay-group-milestone-sets";
import { keepListSearch } from "../lib/search";
import {
  supplementaryCycleFields,
  supplementaryCycleNameTaken,
  supplementaryCyclesTabOf,
} from "../lib/supplementary-cycles";
import {
  invalidIn,
  toastSaveUnlessArchived,
  type ArchivedMeanwhile,
} from "../lib/submission-toast";

import type { Route } from "./+types/supplementary-cycle-new";

/** The Legal Entity's Supplementary cycles tab, keeping the list's search. */
const tabOf = (url: URL, legalEntityId: string) =>
  `${supplementaryCyclesTabOf(legalEntityId)}${keepListSearch(url.search)}`;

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
  if (payGroup.archived) throw redirect(tabOf(url, legalEntity.id));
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
 * search. A form that doesn't validate, whose name another of the Pay
 * group's cycles has, or whose Milestone set is refused, comes back with
 * each wrong field's error and what was typed. If the Pay group or its
 * Legal Entity was Archived since the form opened, it says so, for the
 * `clientAction` to leave for its Supplementary cycles tab; an unknown one is
 * not found.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const entities = context.get(entitiesDataContext);
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const parsed = payGroupInput.safeParse(values);
  if (!parsed.success) {
    return invalid(fieldErrors(parsed.error, supplementaryCycleFields));
  }
  const { name, frequency, periodStart, rule, milestoneSetId } = parsed.data;
  const added = await entities.addSupplementaryCycle(
    params.id,
    params.payGroupId,
    { name, frequency, periodStart, rule, milestoneSetId },
  );
  if (!added.ok) {
    switch (added.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "milestoneSetUnavailable":
      case "milestoneSetOtherFrequency":
      case "milestoneSetOtherKind":
      case "milestoneSetArchived":
        return invalid(milestoneSetRefused(added.failure));
      case "nameTaken": {
        const payGroup = await entities.findPayGroup(
          params.id,
          params.payGroupId,
        );
        return invalid({
          payGroupName: supplementaryCycleNameTaken(
            payGroup?.name ?? "Its pay group",
            added.holder,
          ),
        });
      }
      case "payGroupArchived":
      case "legalEntityArchived": {
        const [legalEntity, payGroup] = await Promise.all([
          entities.findLegalEntity(params.id),
          entities.findPayGroup(params.id, params.payGroupId),
        ]);
        return {
          archivedName:
            (added.failure === "payGroupArchived"
              ? payGroup?.name
              : legalEntity?.legalName) ?? "",
          page: tabOf(url, params.id),
        } satisfies ArchivedMeanwhile;
      }
    }
  }
  return redirect(tabOf(url, params.id));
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
