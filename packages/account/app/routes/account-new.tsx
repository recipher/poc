import { mayCreate } from "@poc/fga/react-router.server";
import { invalidIn, toastSubmission } from "@poc/ui/react-router";
import { data } from "react-router";

import { AccountForm } from "../components/account-form";
import { accountDataContext } from "../data/accounts.server";
import { readAccount, toAccount } from "../lib/account-form.server";
import { accountToasts } from "../lib/account-toasts";
import { useListSearch } from "../lib/search";

import type { Route } from "./+types/account-new";

/** Not found for a User who may not create Accounts. */
export async function loader({ context }: Route.LoaderArgs) {
  if (!(await mayCreate(context, "account"))) throw data(null, { status: 404 });
  return null;
}

/**
 * Adds the Account if FGA, asked with `HIGHER_CONSISTENCY`, says the User
 * may create Accounts.
 */
export async function action({ request, context }: Route.ActionArgs) {
  if (!(await mayCreate(context, "account", { mutation: true }))) {
    throw data(null, { status: 404 });
  }
  const submitted = await readAccount(request);
  if (!submitted.ok) return submitted.response;

  const added = await context
    .get(accountDataContext)
    .addAccount(submitted.input);
  return toAccount(request, added.value.id);
}

/**
 * Says it saved the Account once it's saved, or keeps the form as it was,
 * with an error toast, if the save fails.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, accountToasts);
}

export function meta() {
  return [{ title: "New Account" }];
}

/** A blank Account to add, beside the list. */
export default function AccountNew({ actionData }: Route.ComponentProps) {
  const search = useListSearch();

  return (
    <AccountForm
      title="New Account"
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: "/", search }}
    />
  );
}
