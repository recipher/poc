import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { PayrollProviderForm } from "../components/payroll-provider-form";
import { PayrollProviderNotFound } from "../components/payroll-provider-not-found";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { payrollProviderInput } from "../data/payroll-provider-input.server";
import {
  payrollProviderPageOf,
  usePayrollProviderSearch,
} from "../lib/payroll-provider-search";
import {
  payrollProviderFields,
  payrollProviderHasMembers,
  payrollProviderNameTaken,
} from "../lib/payroll-providers";
import {
  invalidIn,
  toastSaveUnlessArchived,
  useLeaveUnsaved,
  type ArchivedMeanwhile,
} from "../lib/submission-toast";

import type { Route } from "./+types/payroll-provider-edit";

/**
 * The Payroll provider to edit, and whether it has an Overseas basis, which
 * changing its Country removes. An Archived one is read-only, so its edit
 * URL shows its page. Not found for an unknown or malformed id.
 */
export async function loader({ url, params, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const entities = context.get(entitiesDataContext);
  const [payrollProvider, overseasBasis] = await Promise.all([
    entities.findPayrollProvider(params.id),
    entities.findOverseasBasis(params.id),
  ]);
  if (!payrollProvider) throw data(null, { status: 404 });
  if (payrollProvider.archived) {
    throw redirect(payrollProviderPageOf(url, payrollProvider.id));
  }
  return { payrollProvider, hasOverseasBasis: overseasBasis !== null };
}

/**
 * Saves the Payroll provider the form submitted, then goes to its page,
 * keeping the list's search. A form that doesn't validate, whose name its
 * Country already has, or whose kind can't change, comes back with each wrong field's error and
 * what was typed.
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

  const parsed = payrollProviderInput.safeParse(values);
  if (!parsed.success) {
    return invalid(fieldErrors(parsed.error, payrollProviderFields));
  }
  const entities = context.get(entitiesDataContext);
  const edited = await entities.editPayrollProvider(params.id, parsed.data);
  if (!edited.ok) {
    switch (edited.failure) {
      case "notFound":
        throw data(null, { status: 404 });
      case "nameTaken":
        return invalid({
          payrollProviderName: payrollProviderNameTaken(
            edited.holder,
            parsed.data.country,
          ),
        });
      case "hasMembers":
        return invalid({ kind: payrollProviderHasMembers(edited.members) });
      case "archived": {
        // Archived since the form opened: it's read-only now, so the
        // `clientAction` shows it as it is, saying why the edit wasn't saved.
        const payrollProvider = await entities.findPayrollProvider(params.id);
        return {
          archivedName: payrollProvider?.name ?? parsed.data.name,
          page: payrollProviderPageOf(url, params.id),
        } satisfies ArchivedMeanwhile;
      }
    }
  }
  return redirect(payrollProviderPageOf(url, params.id));
}

/**
 * Says it saved the Payroll provider once it's saved, or keeps the form as
 * it was, with an error toast, if the save fails unexpectedly
 * (`toastSaveUnlessArchived`).
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSaveUnlessArchived(serverAction, request, "payrollProviderName");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    {
      title: loaderData
        ? `Edit ${loaderData.payrollProvider.name}`
        : "Payroll Providers",
    },
  ];
}

/**
 * The Payroll provider's fields, filled in, to change, beside the list.
 * Cancel goes back to its page.
 */
export default function PayrollProviderEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { payrollProvider, hasOverseasBasis } = loaderData;
  const search = usePayrollProviderSearch();
  useLeaveUnsaved();

  return (
    <PayrollProviderForm
      title={`Edit ${payrollProvider.name}`}
      payrollProvider={payrollProvider}
      hasOverseasBasis={hasOverseasBasis}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: `/providers/${payrollProvider.id}`, search }}
    />
  );
}

/** An unknown Payroll provider: not found, beside the list, as its page is. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <PayrollProviderNotFound error={error} />;
}
