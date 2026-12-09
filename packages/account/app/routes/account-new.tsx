import { data } from "react-router";

import { AccountForm } from "../components/account-form";
import { accountDataContext } from "../data/accounts.server";
import { mayCreateAccounts } from "../lib/account-actions.server";
import { readAccount, toAccount } from "../lib/account-form.server";
import { useListSearch } from "../lib/search";
import {
  failurePrefixFor,
  invalidIn,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

import type { Route } from "./+types/account-new";

/** Not found for a User who may not create Accounts. */
export async function loader({ context }: Route.LoaderArgs) {
  if (!(await mayCreateAccounts(context))) throw data(null, { status: 404 });
  return null;
}

/**
 * Adds the Account if FGA, asked with `HIGHER_CONSISTENCY`, says the User
 * may create Accounts.
 */
export async function action({ request, context }: Route.ActionArgs) {
  if (!(await mayCreateAccounts(context, { mutation: true }))) {
    throw data(null, { status: 404 });
  }
  const submitted = await readAccount(request);
  if (!submitted.ok) return submitted.response;

  const added = await context
    .get(accountDataContext)
    .addAccount(submitted.input);
  return toAccount(request, added.value.id);
}

/** Keeps the form as it was, with an error toast, if the save fails. */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastUnexpectedFailure(serverAction, await failurePrefixFor(request));
}

export function meta() {
  return [{ title: "New account" }];
}

/** A blank Account to add, beside the list. */
export default function AccountNew({ actionData }: Route.ComponentProps) {
  const search = useListSearch();
  useSubmissionToast();

  return (
    <AccountForm
      title="New account"
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: "/", search }}
    />
  );
}
