import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/administrator.server";
import { LegalEntityForm } from "../components/legal-entity-form";
import { LegalEntityNotFound } from "../components/legal-entity-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  fieldErrors,
  legalEntityEdit,
} from "../data/legal-entity-input.server";
import {
  legalEntityFields,
  registrationNumberTaken,
} from "../lib/legal-entity-checks";
import { operationsTeamRefusals } from "../lib/operations-teams";
import { payrollProviderRefused } from "../lib/payroll-provider-refusals";
import { legalEntityPageOf, useListSearch } from "../lib/search";
import {
  invalidIn,
  toastSaveUnlessArchived,
  useLeaveUnsaved,
  type ArchivedMeanwhile,
} from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-edit";

/**
 * The Legal Entity to edit, the Payroll providers it may choose: the
 * open ones, by name, and its own, if that's Archived, so a save that
 * doesn't change it keeps it, and the open Operations teams. An Archived Legal Entity is read-only, so
 * its edit URL shows its page. Not found for an unknown or malformed id.
 */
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
    operationsTeams: allOperationsTeams.filter(({ archived }) => !archived),
  };
}

/**
 * Saves the Legal Entity the form submitted, then goes to its page, keeping
 * the list's search. A form that doesn't validate, or whose registration
 * number the save refuses, comes back with each wrong field's error and
 * what was typed, as does one whose newly chosen Payroll provider or
 * Operations team has been Archived or is gone. Whom it belongs to isn't submitted: it never
 * changes.
 */
export async function action({
  request,
  url,
  params,
  context,
}: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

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

/**
 * Says it saved the Legal Entity once it's saved, or keeps the form as it
 * was, with an error toast, if the save fails unexpectedly
 * (`toastSaveUnlessArchived`).
 */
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

/**
 * The Legal Entity's fields, filled in, to change, beside the list: whom it
 * belongs to read-only. Cancel goes back to its page.
 */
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
      cancelTo={{ pathname: `/entities/${legalEntity.id}`, search }}
    />
  );
}

/** An unknown Legal Entity: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <LegalEntityNotFound error={error} />;
}
