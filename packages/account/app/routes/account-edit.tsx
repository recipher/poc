import { toEmailKey } from "@poc/events";
import { ProfileSplit } from "@poc/ui/components/profile-split";
import {
  ownerChangeField,
  toOwnerChange,
} from "@poc/ui/components/owner-change-dialog";
import { RecordProfile } from "@poc/ui/components/record-profile";
import { FgaUnavailable } from "@poc/fga";
import {
  askFga,
  fgaContext,
  recordActions,
} from "@poc/fga/react-router.server";
import { data, redirect, type RouterContextProvider } from "react-router";

import { AccountForm } from "../components/account-form";
import { accountIdentity } from "../components/account-identity";
import { accountDataContext } from "../data/accounts.server";
import { accountPageActions } from "../lib/account-actions.server";
import { readAccount, toAccount } from "../lib/account-form.server";
import { accountPath } from "../lib/account-path";
import { emailChangeOffered } from "@poc/auth/email-change.server";
import { useOneRecord } from "@poc/chrome/one-record";
import { keepListSearch, useListSearch } from "../lib/search";
import {
  invalidIn,
  leaveUnsaved,
  toastSubmission,
  useLeaveUnsaved,
} from "../lib/submission-toast";

import type { Route } from "./+types/account-edit";

/**
 * An Archived Account is read-only, and so is one the User may not edit, so
 * its edit URL shows its detail page. Not found if they may not view it.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const viewed = await askFga(context, (asker) =>
    context
      .get(accountDataContext)
      .findAccountAs(asker, params.id, accountPageActions),
  );
  if (!viewed) throw data(null, { status: 404 });
  const { may, ...account } = viewed;
  if (account.archived || !may.can_edit) throw toAccount(request, account.id);
  return {
    account,
    ownerEditable: may.can_change_owner,
    asksOwnerChange:
      may.can_change_owner === true && emailChangeOffered(account.ownerEmail),
  };
}

/**
 * Saves the Account if FGA, asked with `HIGHER_CONSISTENCY`, says the User
 * may edit it, and may change its Owner if the Owner email changed. Where
 * the Email change is offered, a changed Owner email needs the User's
 * Owner change (ADR 0042): a New Owner saves it; the Same person keeps it,
 * asking Settings to change the Owner's email. Elsewhere, it makes a New
 * Owner, whatever was chosen. A new Country or Region can take the Account
 * out of an Account team member's coverage (ADR 0123): they go to the list.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const may = await recordActions(
    context,
    `account:${params.id}`,
    ["can_edit", "can_change_owner"],
    { mutation: true },
  );
  if (!may.can_edit) throw data(null, { status: 403 });
  const choice = toOwnerChange(
    (await request.clone().formData()).get(ownerChangeField),
  );
  const submitted = await readAccount(request);
  if (!submitted.ok) return submitted.response;

  const accounts = context.get(accountDataContext);
  const current = await accounts.findAccount(params.id);
  if (!current) throw data(null, { status: 404 });
  const ownerChanged =
    toEmailKey(current.ownerEmail) !== toEmailKey(submitted.input.ownerEmail);
  if (ownerChanged && !may.can_change_owner) {
    throw data(null, { status: 403 });
  }
  const asking = ownerChanged && emailChangeOffered(current.ownerEmail);
  if (asking && !choice) throw data(null, { status: 400 });
  const edited = await accounts.editAccount(params.id, submitted.input, {
    samePerson: asking && choice === "samePerson",
  });
  if (!edited.ok) {
    if (edited.failure === "notFound") throw data(null, { status: 404 });
    // Archived since the form opened: it's read-only now, so the
    // `clientAction` shows it as it is, saying why the edit wasn't saved.
    const account = await accounts.findAccount(params.id);
    return { archived: account?.name ?? submitted.input.name };
  }
  const moved =
    current.country !== edited.value.country ||
    current.region !== edited.value.region;
  if (moved && !(await stillViewable(context, params.id))) {
    return redirect(`/${keepListSearch(new URL(request.url).search)}`);
  }
  return toAccount(request, params.id);
}

/** Yes when FGA doesn't answer: the edit is saved, so it mustn't fail. */
async function stillViewable(
  context: Readonly<RouterContextProvider>,
  id: string,
) {
  try {
    return await context
      .get(fgaContext)
      .check(`account:${id}`, "can_view", { mutation: true });
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    return true;
  }
}

/**
 * Says it saved the Account once it's saved, or keeps the form as it was,
 * with an error toast, if the save fails unexpectedly. If the Account was Archived since the form opened, shows its
 * read-only detail page, with an error toast; what was typed is lost.
 */
export async function clientAction({
  request,
  params,
  serverAction,
}: Route.ClientActionArgs) {
  const saved = await toastSubmission(serverAction, request);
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
  const { account, ownerEditable, asksOwnerChange } = loaderData;
  const search = useListSearch();
  const oneAccount = useOneRecord();
  useLeaveUnsaved();

  const form = (
    <AccountForm
      title={`Edit ${account.name}`}
      account={account}
      ownerEditable={ownerEditable}
      asksOwnerChange={asksOwnerChange}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: `/accounts/${account.id}`, search }}
    />
  );
  // The User's only Account: its profile stays on the left, without the
  // page's actions, as it's being edited.
  return oneAccount ? (
    <ProfileSplit
      label="Account"
      profile={<RecordProfile {...accountIdentity(account)} />}
    >
      {form}
    </ProfileSplit>
  ) : (
    form
  );
}
