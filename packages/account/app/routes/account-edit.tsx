import { data } from "react-router";

import { AccountForm } from "../components/account-form";
import { accountDataContext } from "../data/accounts.server";
import { readAccount, toAccount } from "../lib/account-form.server";
import { accountPath } from "../lib/account-path";
import { useListSearch } from "../lib/search";
import {
  leaveUnsaved,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";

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

  const accounts = context.get(accountDataContext);
  const edited = await accounts.editAccount(params.id, submitted.input);
  if (!edited.ok) {
    if (edited.failure === "notFound") throw data(null, { status: 404 });
    // Archived since the form opened: it's read-only now, so the
    // `clientAction` shows it as it is, saying why the edit wasn't saved.
    const account = await accounts.findAccount(params.id);
    return { archived: account?.name ?? submitted.input.name };
  }
  return toAccount(request, params.id);
}

/**
 * Keeps the form as it was, with an error toast, if the save fails
 * unexpectedly. If the Account was Archived since the form opened, shows its
 * read-only detail page, with an error toast; what was typed is lost.
 */
export async function clientAction({
  request,
  params,
  serverAction,
}: Route.ClientActionArgs) {
  const name = (await request.clone().formData()).get("name");
  const saved = await toastUnexpectedFailure(
    serverAction,
    `Couldn't save ${name}`,
  );
  if (saved && "archived" in saved) {
    return leaveUnsaved(
      `Couldn't save ${saved.archived}: it was archived by someone else`,
      accountPath(request, params.id),
    );
  }
  return saved;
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
  useSubmissionToast((submitted) => `Saved ${submitted.get("name")}`);

  return (
    <AccountForm
      title={`Edit ${account.name}`}
      account={account}
      invalid={actionData && "errors" in actionData ? actionData : undefined}
      cancelTo={{ pathname: `/accounts/${account.id}`, search }}
    />
  );
}
