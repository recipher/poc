import { data, redirect } from "react-router";

import {
  requireAdministrator,
  requireAdministratorToWrite,
} from "../lib/administrator.server";
import { PayrollProviderForm } from "../components/payroll-provider-form";
import { entitiesDataContext } from "../data/legal-entities.server";
import { fieldErrors } from "../data/legal-entity-input.server";
import { payrollProviderInput } from "../data/payroll-provider-input.server";
import {
  payrollProviderListSearchOf,
  payrollProviderPageOf,
  usePayrollProviderSearch,
} from "../lib/payroll-provider-search";
import {
  payrollProviderFields,
  payrollProviderNameTaken,
} from "../lib/payroll-providers";
import { invalidIn, toastSubmission } from "../lib/submission-toast";

import type { Route } from "./+types/payroll-provider-new";

/** The Country and kind to start with: the list's filters', if set. */
export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  const { country, kind } = payrollProviderListSearchOf(url.search);
  return { country, kind };
}

/**
 * Adds the Payroll provider the form submitted, then goes to its page,
 * keeping the list's search. A form that doesn't validate, or whose name
 * its Country already has, comes back with each wrong field's error and
 * what was typed.
 */
export async function action({ request, url, context }: Route.ActionArgs) {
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

/**
 * Says it added the Payroll provider once it's saved, or keeps the form as
 * it was, with an error toast, if the save fails.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, "payrollProviderName");
}

export function meta() {
  return [{ title: "Add a payroll provider" }];
}

/**
 * A blank Payroll provider to add, beside the list, in the list's Country
 * and of its kind, if it's filtered to them. Cancel goes back to the list.
 */
export default function PayrollProviderNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = usePayrollProviderSearch();

  return (
    <PayrollProviderForm
      title="Add a payroll provider"
      initial={loaderData}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: "/providers", search }}
    />
  );
}
