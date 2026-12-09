import { emailChangeOffered } from "@poc/auth/email-change.server";
import { toEmailKey } from "@poc/events";
import {
  ownerChangeField,
  toOwnerChange,
} from "@poc/ui/components/owner-change-dialog";
import { ProfileSplit } from "@poc/ui/components/profile-split";
import { RecordProfile } from "@poc/ui/components/record-profile";
import { recordActions } from "@poc/fga/react-router.server";
import { data, useLocation } from "react-router";

import { WorkerForm } from "../components/worker-form";
import { workerIdentity } from "../components/worker-identity";
import { workerDataContext } from "../data/workers.server";
import { useOneRecord } from "@poc/chrome/one-record";
import {
  failurePrefixFor,
  invalidIn,
  leaveUnsaved,
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";
import { workerPath } from "../lib/worker-path";
import {
  isAdministrator,
  workerAccountViewable,
  workerPageActions,
} from "../lib/worker-actions.server";
import {
  accountOptions,
  accountRequired,
  checkAccountChoice,
  currentAccount,
  failed,
  invalid,
  readWorker,
  toWorker,
} from "../lib/worker-form.server";

import type { Route } from "./+types/worker-edit";

/**
 * An Archived Worker is read-only, and so is one the User may not edit, so
 * its edit URL shows its detail page. Not found if they may not view it.
 * The email is read-only without `can_change_email`, and the Account
 * without `can_change_account`; anyone but an Administrator who may
 * change it must choose one. One who may not keeps it as it is, none
 * included.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const may = await recordActions(
    context,
    `worker:${params.id}`,
    workerPageActions,
  );
  const workers = context.get(workerDataContext);
  const worker = await workers.findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  if (worker.archived || !may.can_edit) throw toWorker(request, worker.id);
  return {
    worker,
    accountViewable: await workerAccountViewable(context, worker),
    emailEditable: may.can_change_email,
    asksOwnerChange:
      may.can_change_email === true && emailChangeOffered(worker.email),
    accountEditable: may.can_change_account,
    accountRequired:
      may.can_change_account && !(await isAdministrator(context)),
    accounts: may.can_change_account
      ? await accountOptions(context, workers, worker)
      : currentAccount(worker),
  };
}

/**
 * Saves the Worker if FGA, asked with `HIGHER_CONSISTENCY`, says the User
 * may edit it, may change its email if that changed, and may move it if its
 * Account changed: to an Account they may add a Worker to, or, only for an
 * Administrator, to none. Where the Email change is offered, a changed
 * email needs the User's Owner change (ADR 0042): a New Owner saves it;
 * the Same person keeps it, asking Settings to change the Owner's email.
 * Elsewhere, it makes a New Owner, whatever was chosen.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const may = await recordActions(
    context,
    `worker:${params.id}`,
    ["can_edit", "can_change_email", "can_change_account"],
    { mutation: true },
  );
  if (!may.can_edit) throw data(null, { status: 403 });
  const choice = toOwnerChange(
    (await request.clone().formData()).get(ownerChangeField),
  );
  const submitted = await readWorker(request);
  if (!submitted.ok) return submitted.response;

  const workers = context.get(workerDataContext);
  const current = await workers.findWorker(params.id);
  if (!current) throw data(null, { status: 404 });
  const { email, accountId } = submitted.input;
  const emailChanged = toEmailKey(email) !== toEmailKey(current.email);
  if (emailChanged && !may.can_change_email) throw data(null, { status: 403 });
  const asking = emailChanged && emailChangeOffered(current.email);
  if (asking && !choice) throw data(null, { status: 400 });
  if (accountId !== current.accountId) {
    if (!may.can_change_account) throw data(null, { status: 403 });
    if ((await checkAccountChoice(context, accountId)) === "accountRequired")
      return invalid(accountRequired, submitted.values);
  }
  const edited = await workers.editWorker(params.id, submitted.input, {
    samePerson: asking && choice === "samePerson",
  });
  if (!edited.ok) {
    if (
      edited.failure === "emailTaken" ||
      edited.failure === "accountUnavailable"
    ) {
      return invalid(failed(edited.failure), submitted.values);
    }
    if (edited.failure === "notFound") throw data(null, { status: 404 });
    // Archived since the form opened: it's read-only now, so the
    // `clientAction` shows it as it is, saying why the edit wasn't saved.
    const worker = await workers.findWorker(params.id);
    return { archived: worker?.name ?? submitted.input.name };
  }
  return toWorker(request, params.id);
}

/**
 * Keeps the form as it was, with an error toast, if the save fails
 * unexpectedly. If the Worker was Archived since the form opened, shows its
 * read-only detail page, with an error toast; what was typed is lost.
 */
export async function clientAction({
  request,
  params,
  serverAction,
}: Route.ClientActionArgs) {
  const saved = await toastUnexpectedFailure(
    serverAction,
    await failurePrefixFor(request),
  );
  if (saved && "archived" in saved) {
    return leaveUnsaved(
      `Couldn't save ${saved.archived}: it was archived by someone else`,
      workerPath(request, params.id),
    );
  }
  return saved;
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: loaderData ? `Edit ${loaderData.worker.name}` : "Workers" }];
}

/**
 * The Worker's every field, filled in, to change. A Nudge revalidates this
 * page (the Workers list hears every `worker` Nudge), so the fields stay
 * uncontrolled and the form unkeyed: what the User has typed survives it.
 */
export default function WorkerEdit({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const {
    worker,
    accountViewable,
    accounts,
    emailEditable,
    asksOwnerChange,
    accountEditable,
    accountRequired,
  } = loaderData;
  const { search } = useLocation();
  const oneWorker = useOneRecord();
  useSubmissionToast();

  const form = (
    <WorkerForm
      title={`Edit ${worker.name}`}
      worker={worker}
      accounts={accounts}
      emailEditable={emailEditable}
      asksOwnerChange={asksOwnerChange}
      accountEditable={accountEditable}
      accountRequired={accountRequired}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: `/workers/${worker.id}`, search }}
    />
  );
  // The User's only Worker: its profile stays on the left, without the
  // page's actions, as it's being edited.
  return oneWorker ? (
    <ProfileSplit
      label="Worker"
      profile={<RecordProfile {...workerIdentity(worker, accountViewable)} />}
    >
      {form}
    </ProfileSplit>
  ) : (
    form
  );
}
