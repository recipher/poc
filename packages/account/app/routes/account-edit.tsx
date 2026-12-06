import { data } from "react-router";

import { AccountForm } from "../components/account-form";
import { accountDataContext } from "../data/accounts.server";
import { readAccount, toAccount } from "../lib/account-form.server";
import { useListSearch } from "../lib/search";

import type { Route } from "./+types/account-edit";

/** An Archived Account is read-only, so its edit URL shows its detail page. */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const account = await context.get(accountDataContext).findAccount(params.id);
  if (!account) throw data(null, { status: 404 });
  if (account.archived) throw toAccount(request, account.id);
  return { account };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const submitted = await readAccount(request);
  if (!submitted.ok) return submitted.response;

  const edited = await context
    .get(accountDataContext)
    .editAccount(params.id, submitted.input);
  // Archived since the form opened: it's read-only now, so show it as it is.
  if (!edited.ok && edited.failure === "notFound") {
    throw data(null, { status: 404 });
  }
  return toAccount(request, params.id);
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [
    { title: loaderData ? `Edit ${loaderData.account.name}` : "Accounts" },
  ];
}

/**
 * The Account's every field, filled in, to change. A Nudge revalidates this
 * page (the Accounts list hears every `account` Nudge), so the fields stay
 * uncontrolled and the form unkeyed: what the User has typed survives it.
 */
export default function AccountEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { account } = loaderData;
  const search = useListSearch();

  return (
    <AccountForm
      title={`Edit ${account.name}`}
      account={account}
      invalid={actionData}
      cancelTo={{ pathname: `/accounts/${account.id}`, search }}
    />
  );
}
