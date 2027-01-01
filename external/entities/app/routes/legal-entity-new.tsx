import { invalidIn, toastSubmission } from "@poc/ui/react-router";
import { redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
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
import { readForm } from "../lib/form-values.server";
import {
  legalEntityFields,
  registrationNumberTaken,
} from "../lib/legal-entity-checks";
import {
  mayOperateLegalEntities,
  operationsTeamRefusals,
} from "../lib/operations-teams";
import { milestoneSetRefused } from "../lib/pay-group-milestone-sets";
import { payrollProviderRefused } from "../lib/payroll-provider-refusals";
import { payGroupInput } from "../data/pay-group-input.server";
import { payGroupFields } from "../lib/pay-group-checks";
import {
  legalEntitiesPath,
  legalEntityPageOf,
  listSearchOf,
  useListSearch,
} from "../lib/search";
import { recordToasts } from "../lib/record-toasts";

import type { Route } from "./+types/legal-entity-new";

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
    operationsTeams: allOperationsTeams.filter(mayOperateLegalEntities),
    milestoneSets,
    belongsTo:
      belongsTo === "internal" || accounts.some(({ id }) => id === belongsTo)
        ? belongsTo
        : undefined,
  };
}

function refusal(
  added: Extract<AddLegalEntityResult, { ok: false }>,
  { country }: LegalEntityInput,
) {
  switch (added.failure) {
    case "accountArchived":
      return { belongsTo: "That Account is Archived now" };
    case "accountUnavailable":
      return { belongsTo: "That Account is no longer available" };
    case "payrollProviderArchived":
    case "payrollProviderUnavailable":
      return payrollProviderRefused(
        "of" in added ? "payGroupPayrollProviderId" : "payrollProviderId",
        added.failure,
      );
    case "operationsTeamArchived":
    case "operationsTeamNotPayroll":
    case "operationsTeamUnavailable":
      return { operationsTeamId: operationsTeamRefusals[added.failure] };
    case "milestoneSetUnavailable":
    case "milestoneSetOtherFrequency":
    case "milestoneSetOtherKind":
    case "milestoneSetArchived":
      return milestoneSetRefused(added.failure);
    case "registrationNumberTaken":
      return {
        registrationNumber: registrationNumberTaken(added.holder, country),
      };
  }
}

export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const { values, invalid } = await readForm(request);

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

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, recordToasts);
}

export function meta() {
  return [{ title: "Add a Legal Entity" }];
}

export default function LegalEntityNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = useListSearch();

  return (
    <LegalEntityForm
      title="Add a Legal Entity"
      accounts={loaderData.accounts}
      belongsTo={loaderData.belongsTo}
      payrollProviders={loaderData.payrollProviders}
      operationsTeams={loaderData.operationsTeams}
      milestoneSets={loaderData.milestoneSets}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: legalEntitiesPath, search }}
    />
  );
}
