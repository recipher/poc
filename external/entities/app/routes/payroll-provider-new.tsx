import { invalidIn, toastSubmission } from "@poc/ui/react-router";
import { redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/fga.server";
import { PayrollProviderForm } from "../components/payroll-provider-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { payrollProviderInput } from "../data/payroll-provider-input.server";
import { readForm } from "../lib/form-values.server";
import {
  payrollProviderListSearchOf,
  payrollProviderPageOf,
  payrollProvidersPath,
  usePayrollProviderSearch,
} from "../lib/payroll-provider-search";
import {
  payrollProviderFields,
  payrollProviderNameTaken,
} from "../lib/payroll-providers";
import { recordToasts } from "../lib/record-toasts";

import type { Route } from "./+types/payroll-provider-new";

export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const { country, kind } = payrollProviderListSearchOf(url.search);
  return { country, kind };
}

export async function action({ request, url, context }: Route.ActionArgs) {
  await requireAdministratorToWrite(context);
  const { values, invalid } = await readForm(request);

  const parsed = payrollProviderInput.safeParse(values);
  if (!parsed.success) {
    return invalid(fieldErrors(parsed.error, payrollProviderFields));
  }
  const added = await context
    .get(entitiesDataContext)
    .addPayrollProvider(parsed.data);
  if (!added.ok) {
    return invalid({
      payrollProviderName: payrollProviderNameTaken(
        added.holder,
        parsed.data.country,
      ),
    });
  }
  return redirect(payrollProviderPageOf(url, added.value.id));
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, recordToasts);
}

export function meta() {
  return [{ title: "Add a Payroll provider" }];
}

export default function PayrollProviderNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = usePayrollProviderSearch();

  return (
    <PayrollProviderForm
      title="Add a Payroll provider"
      initial={loaderData}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: payrollProvidersPath, search }}
    />
  );
}
