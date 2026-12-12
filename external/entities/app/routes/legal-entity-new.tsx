import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/administrator.server";
import { LegalEntityForm } from "../components/legal-entity-form";
import {
  entitiesDataContext,
  type AddLegalEntityResult,
} from "../data/legal-entities.server";
import {
  fieldErrors,
  legalEntityInput,
  type LegalEntityInput,
} from "../data/legal-entity-input.server";
import {
  legalEntityFields,
  registrationNumberTaken,
} from "../lib/legal-entity-checks";
import { operationsTeamRefusals } from "../lib/operations-teams";
import { milestoneSetRefused } from "../lib/pay-group-milestone-sets";
import { payrollProviderRefused } from "../lib/payroll-provider-refusals";
import { payGroupInput } from "../data/pay-group-input.server";
import { payGroupFields } from "../lib/pay-group-checks";
import { legalEntityPageOf, listSearchOf, useListSearch } from "../lib/search";
import { invalidIn, toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-new";

/**
 * The open Accounts, by name, for Belongs to, whom it belongs to to start
 * with: the list's `belongsTo`, if that's Internal or one of them, the
 * open Payroll providers, by name, for its Payroll provider, the open
 * Operations teams, by name, for its team, and the open Milestone sets, of
 * both kinds, for its first Pay group's.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [allAccounts, allPayrollProviders, allOperationsTeams, milestoneSets] =
    await Promise.all([
      entities.listAccounts(),
      entities.listPayrollProviders(),
      entities.listOperationsTeams(),
      entities.listMilestoneSetChoices(),
    ]);
  const accounts = allAccounts.filter((account) => !account.archived);
  const { belongsTo } = listSearchOf(url.search);
  return {
    accounts,
    payrollProviders: allPayrollProviders.filter(
      (payrollProvider) => !payrollProvider.archived,
    ),
    operationsTeams: allOperationsTeams.filter(({ archived }) => !archived),
    milestoneSets,
    belongsTo:
      belongsTo === "internal" || accounts.some(({ id }) => id === belongsTo)
        ? belongsTo
        : undefined,
  };
}

/** Why a refused add's field is wrong, by field. */
function refusal(
  added: Extract<AddLegalEntityResult, { ok: false }>,
  { country }: LegalEntityInput,
) {
  switch (added.failure) {
    case "accountArchived":
      return { belongsTo: "That account is archived now" };
    case "accountUnavailable":
      return { belongsTo: "That account is no longer available" };
    case "payrollProviderArchived":
    case "payrollProviderUnavailable":
      // The Legal Entity's, or its first Pay group's own.
      return payrollProviderRefused(
        "of" in added ? "payGroupPayrollProviderId" : "payrollProviderId",
        added.failure,
      );
    case "operationsTeamArchived":
    case "operationsTeamUnavailable":
      return { operationsTeamId: operationsTeamRefusals[added.failure] };
    case "milestoneSetUnavailable":
    case "milestoneSetOtherFrequency":
    case "milestoneSetOtherKind":
    case "milestoneSetArchived":
      // Its first Pay group's.
      return milestoneSetRefused(added.failure);
    case "registrationNumberTaken":
      return {
        registrationNumber: registrationNumberTaken(added.holder, country),
      };
  }
}

/**
 * Adds the Legal Entity the form submitted, then goes to its page, keeping
 * the list's search. A form that doesn't validate, or whose Account or
 * registration number the save refuses, comes back with each wrong field's
 * error and what was typed.
 */
export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const parsed = legalEntityInput.safeParse(values);
  const payGroup = payGroupInput.safeParse(values);
  if (!parsed.success || !payGroup.success) {
    return invalid({
      ...(parsed.error && fieldErrors(parsed.error, legalEntityFields)),
      ...(payGroup.error && fieldErrors(payGroup.error, payGroupFields)),
    });
  }
  const added = await context
    .get(entitiesDataContext)
    .addLegalEntity({ ...parsed.data, firstPayGroup: payGroup.data });
  if (!added.ok) return invalid(refusal(added, parsed.data));
  return redirect(legalEntityPageOf(url, added.value.id));
}

/**
 * Says it added the Legal Entity once it's saved, or keeps the form as it
 * was, with an error toast, if the save fails.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, "legalName");
}

export function meta() {
  return [{ title: "Add a legal entity" }];
}

/**
 * A blank Legal Entity to add, beside the list, belonging to the list's
 * `belongsTo` if that may have one. Cancel goes back to the list.
 */
export default function LegalEntityNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = useListSearch();

  return (
    <LegalEntityForm
      title="Add a legal entity"
      accounts={loaderData.accounts}
      belongsTo={loaderData.belongsTo}
      payrollProviders={loaderData.payrollProviders}
      operationsTeams={loaderData.operationsTeams}
      milestoneSets={loaderData.milestoneSets}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: "/entities", search }}
    />
  );
}
