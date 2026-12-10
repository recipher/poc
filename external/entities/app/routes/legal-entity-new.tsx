import { countryName } from "@poc/ui/lib/countries";
import { data, redirect } from "react-router";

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
import { legalEntityFields } from "../lib/legal-entity-checks";
import { keepListSearch, listSearchOf, useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  invalidIn,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/legal-entity-new";

/**
 * The open Accounts, by name, for Belongs to, and whom it belongs to to
 * start with: the list's `owner`, if that's Internal or one of them.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  const accounts = (
    await context.get(entitiesDataContext).listAccounts()
  ).filter((account) => !account.archived);
  const { owner } = listSearchOf(url.search);
  return {
    accounts,
    belongsTo:
      owner === "internal" || accounts.some(({ id }) => id === owner)
        ? owner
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
    case "registrationNumberTaken": {
      const { legalName, archived } = added.holder;
      return {
        registrationNumber: `${legalName} already has this registration number in ${countryName(country)}${archived ? " (archived)" : ""}`,
      };
    }
  }
}

/**
 * Adds the Legal Entity the form submitted, then goes to its page, keeping
 * the list's search. A form that doesn't validate, or whose Account or
 * registration number the save refuses, comes back with each wrong field's
 * error and what was typed.
 */
export async function action({ request, url, context }: Route.ActionArgs) {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const invalid = (errors: Partial<Record<string, string>>) =>
    data({ errors, values }, { status: 400 });

  const parsed = legalEntityInput.safeParse(values);
  if (!parsed.success) {
    return invalid(fieldErrors(parsed.error, legalEntityFields));
  }
  const added = await context
    .get(entitiesDataContext)
    .addLegalEntity(parsed.data);
  if (!added.ok) return invalid(refusal(added, parsed.data));
  return redirect(`/entities/${added.value.id}${keepListSearch(url.search)}`);
}

/** Keeps the form as it was, with an error toast, if the save fails. */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastUnexpectedFailure(serverAction, await failurePrefixFor(request));
}

export function meta() {
  return [{ title: "Add a legal entity" }];
}

/**
 * A blank Legal Entity to add, beside the list, belonging to the list's
 * `owner` if that may have one. Cancel goes back to the list.
 */
export default function LegalEntityNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = useListSearch();
  useSubmissionToast();

  return (
    <LegalEntityForm
      title="Add a legal entity"
      accounts={loaderData.accounts}
      belongsTo={loaderData.belongsTo}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: "/entities", search }}
    />
  );
}
