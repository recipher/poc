import { emailChangeOffered } from "@poc/auth/email-change.server";
import { toEmailKey } from "@poc/events";
import {
  ownerChangeField,
  toOwnerChange,
} from "@poc/ui/patterns/owner-change-dialog";
import { BackLink } from "@poc/ui/patterns/back-link";
import { ProfileSplit } from "@poc/ui/components/profile-split";
import { RecordProfile } from "@poc/ui/patterns/record-profile";
import {
  askFga,
  movedOutOfView,
  recordActions,
} from "@poc/fga/react-router.server";
import {
  invalidIn,
  leaveUnsaved,
  toastSubmission,
  useAddressSearch,
  useLeaveUnsaved,
  useOneRecord,
} from "@poc/ui/react-router";
import { data, Link } from "react-router";

import { WorkerForm } from "../components/worker-form";
import { workerIdentity } from "../components/worker-identity";
import { WorkerNotFound } from "../components/worker-not-found";
import { workerDataContext } from "../data/workers.server";
import { workerPath } from "../lib/worker-path";
import { workerToasts } from "../lib/worker-toasts";
import {
  datesEditable,
  isAdministrator,
  workerEditActions,
} from "../lib/worker-actions.server";
import {
  accountOptions,
  accountRequired,
  checkAccountChoice,
  currentAccount,
  failed,
  invalid,
  payGroupMismatch,
  readWorker,
  toList,
  toWorker,
} from "../lib/worker-form.server";

import type { Route } from "./+types/worker-edit";
import { isDatesOutOfOrder } from "../lib/worker-checks";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const workers = context.get(workerDataContext);
  const viewed = await askFga(context, (asker) =>
    workers.findWorkerAs(asker, params.id, workerEditActions),
  );
  if (!viewed) throw data(null, { status: 404 });
  const { may, accountViewable, payGroupViewable, ...worker } = viewed;
  if (worker.archived || !may.can_edit) throw toWorker(request, worker.id);
  const administrator = await isAdministrator(context);
  return {
    worker,
    accountViewable,
    payGroupViewable,
    administrator,
    emailEditable: may.can_change_email,
    asksOwnerChange:
      may.can_change_email === true && emailChangeOffered(worker.email),
    accountEditable: may.can_change_account,
    datesEditable: datesEditable(may),
    accountRequired: may.can_change_account && !administrator,
    accounts: may.can_change_account
      ? await accountOptions(context, workers, worker)
      : currentAccount(worker),
    payGroups: administrator ? await workers.listPayGroups() : undefined,
  };
}

/**
 * Uses `HIGHER_CONSISTENCY` for FGA checks; email changes follow ADR 0042
 * (New Owner vs. Same person via Settings).
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const may = await recordActions(
    context,
    `worker:${params.id}`,
    ["can_edit", "can_change_email", "can_change_account", "owner"],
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
  const { email, accountId, startDate, serviceDate, leavingDate } =
    submitted.input;
  const datesChanged =
    startDate !== current.startDate ||
    (serviceDate !== undefined && serviceDate !== current.serviceDate) ||
    (leavingDate !== undefined && leavingDate !== current.leavingDate);
  if (datesChanged && !datesEditable(may)) throw data(null, { status: 403 });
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
    administrator: await isAdministrator(context, { mutation: true }),
  });
  if (!edited.ok) {
    if (
      edited.failure === "emailTaken" ||
      edited.failure === "accountUnavailable" ||
      edited.failure === "payGroupUnavailable" ||
      isDatesOutOfOrder(edited.failure)
    ) {
      return invalid(failed(edited.failure), submitted.values);
    }
    if (edited.failure === "payGroupMismatch") {
      return invalid(payGroupMismatch(edited), submitted.values);
    }
    if (edited.failure === "notFound") throw data(null, { status: 404 });
    // Archived since the form opened: it's read-only now, so the
    // `clientAction` shows it as it is, saying why the edit wasn't saved.
    const worker = await workers.findWorker(params.id);
    return { archived: worker?.name ?? submitted.input.name };
  }
  // An HR team member's own save can end their teams' coverage (ADR 0123).
  if (
    await movedOutOfView(
      context,
      `worker:${params.id}`,
      current,
      submitted.input,
    )
  ) {
    return toList(request);
  }
  return toWorker(request, params.id);
}

export async function clientAction({
  request,
  params,
  serverAction,
}: Route.ClientActionArgs) {
  const saved = await toastSubmission(serverAction, request, workerToasts);
  if (saved && "archived" in saved) {
    return leaveUnsaved(
      `Couldn’t save ${saved.archived}: it was Archived by someone else`,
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
    payGroupViewable,
    administrator,
    accounts,
    emailEditable,
    asksOwnerChange,
    accountEditable,
    datesEditable,
    accountRequired,
    payGroups,
  } = loaderData;
  const search = useAddressSearch();
  const oneWorker = useOneRecord();
  useLeaveUnsaved();

  const record = { pathname: `/workers/${worker.id}`, search };
  const form = (
    <WorkerForm
      title={`Edit ${worker.name}`}
      worker={worker}
      accounts={accounts}
      emailEditable={emailEditable}
      asksOwnerChange={asksOwnerChange}
      accountEditable={accountEditable}
      datesEditable={datesEditable}
      accountRequired={accountRequired}
      payGroups={payGroups}
      invalid={invalidIn(actionData)}
      cancelTo={record}
    />
  );
  return oneWorker ? (
    <ProfileSplit
      label="Worker"
      profile={
        <RecordProfile
          {...workerIdentity(worker, {
            accountViewable,
            payGroupViewable,
            administrator,
          })}
        />
      }
    >
      {/* With no list to go back to, it's back to the record. */}
      <BackLink
        place={worker.name}
        renderLink={(props) => <Link to={record} {...props} />}
      />
      {form}
    </ProfileSplit>
  ) : (
    form
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <WorkerNotFound error={error} />;
}
