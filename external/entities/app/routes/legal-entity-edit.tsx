import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { LegalEntityForm } from "../components/legal-entity-form";
import { LegalEntityNotFound } from "../components/legal-entity-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  fieldErrors,
  legalEntityEdit,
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
import { payrollProviderRefused } from "../lib/payroll-provider-refusals";
import {
  legalEntitiesPath,
  legalEntityPageOf,
  useListSearch,
} from "../lib/search";
import {
  invalidIn,
  toastSaveUnlessArchived,
  useLeaveUnsaved,
  type ArchivedMeanwhile,
} from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-edit";

export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [legalEntity, allPayrollProviders, allOperationsTeams] =
    await Promise.all([
      entities.findLegalEntity(params.id),
      entities.listPayrollProviders(),
      entities.listOperationsTeams(),
    ]);
  if (!legalEntity) throw data(null, { status: 404 });
  if (legalEntity.archived)
    throw redirect(legalEntityPageOf(url, legalEntity.id));
  return {
    legalEntity,
    payrollProviders: allPayrollProviders.filter(
      (payrollProvider) =>
        !payrollProvider.archived ||
        payrollProvider.id === legalEntity.payrollProvider.id,
    ),
    operationsTeams: allOperationsTeams.filter(mayOperateLegalEntities),
  };
}

export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const { values, invalid } = await readForm(request);

  const parsed = legalEntityEdit.safeParse(values);
  if (!parsed.success) {
    return invalid(fieldErrors(parsed.error, legalEntityFields));
  }
  const entities = context.get(entitiesDataContext);
  const edited = await entities.editLegalEntity(params.id, parsed.data);
  if (!edited.ok) {
    switch (edited.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "payrollProviderArchived":
      case "payrollProviderUnavailable":
        return invalid(
          payrollProviderRefused("payrollProviderId", edited.failure),
        );
      case "operationsTeamArchived":
      case "operationsTeamNotPayroll":
      case "operationsTeamUnavailable":
        return invalid({
          operationsTeamId: operationsTeamRefusals[edited.failure],
        });
      case "registrationNumberTaken":
        return invalid({
          registrationNumber: registrationNumberTaken(
            edited.holder,
            parsed.data.country,
          ),
        });
      case "archived": {
        // Archived since the form opened: it's read-only now, so the
        // `clientAction` shows it as it is, saying why the edit wasn't saved.
        const legalEntity = await entities.findLegalEntity(params.id);
        return {
          archivedName: legalEntity?.legalName ?? parsed.data.legalName,
          page: legalEntityPageOf(url, params.id),
        } satisfies ArchivedMeanwhile;
      }
    }
  }
  return redirect(legalEntityPageOf(url, params.id));
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSaveUnlessArchived(serverAction, request, "legalName");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Edit ${loaderData.legalEntity.legalName}`
        : "Legal Entities",
    },
  ];
}

export default function LegalEntityEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { legalEntity, payrollProviders, operationsTeams } = loaderData;
  const search = useListSearch();
  useLeaveUnsaved();

  return (
    <LegalEntityForm
      title={`Edit ${legalEntity.legalName}`}
      legalEntity={legalEntity}
      payrollProviders={payrollProviders}
      operationsTeams={operationsTeams}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: `${legalEntitiesPath}/${legalEntity.id}`, search }}
    />
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
