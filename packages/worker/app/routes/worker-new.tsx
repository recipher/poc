import { mayCreate } from "@poc/fga/react-router.server";
import { invalidIn, toastSubmission, useOneRecord } from "@poc/ui/react-router";
import { data } from "react-router";

import { BackToWorkers } from "../components/back-to-workers";
import { WorkerForm } from "../components/worker-form";
import { workerDataContext } from "../data/workers.server";
import { isAdministrator } from "../lib/worker-actions.server";
import {
  accountOptions,
  accountRequired,
  checkAccountChoice,
  failed,
  invalid,
  readWorker,
  toWorker,
} from "../lib/worker-form.server";
import { useListSearch } from "../lib/search";
import { workerToasts } from "../lib/worker-toasts";

import type { Route } from "./+types/worker-new";

export async function loader({ request, context }: Route.LoaderArgs) {
  if (!(await mayCreate(context, "worker"))) throw data(null, { status: 404 });
  const workers = context.get(workerDataContext);
  const [accounts, administrator] = await Promise.all([
    accountOptions(context, workers),
    isAdministrator(context),
  ]);
  const given = new URL(request.url).searchParams.get("account");
  return {
    accounts,
    accountRequired: !administrator,
    accountId: accounts.find((account) => account.value === given)?.value,
    payGroups: administrator ? await workers.listPayGroups() : undefined,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  if (!(await mayCreate(context, "worker", { mutation: true })))
    throw data(null, { status: 404 });
  const submitted = await readWorker(request);
  if (!submitted.ok) return submitted.response;
  const choice = await checkAccountChoice(context, submitted.input.accountId);
  if (choice === "accountRequired")
    return invalid(accountRequired, submitted.values);

  const added = await context
    .get(workerDataContext)
    .addWorker(submitted.input, {
      administrator: await isAdministrator(context, { mutation: true }),
    });
  if (!added.ok) return invalid(failed(added.failure), submitted.values);
  return toWorker(request, added.value.id);
}

export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request, workerToasts);
}

export function meta() {
  return [{ title: "New Worker" }];
}

export default function WorkerNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = useListSearch();
  const oneWorker = useOneRecord();

  const form = (
    <WorkerForm
      title="New Worker"
      accounts={loaderData.accounts}
      accountRequired={loaderData.accountRequired}
      accountId={loaderData.accountId}
      payGroups={loaderData.payGroups}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: "/", search }}
    />
  );
  // The page of a User who sees one Worker draws its own `<main>`.
  return oneWorker ? (
    <main className="flex flex-col gap-4 p-6">
      <BackToWorkers />
      {form}
    </main>
  ) : (
    form
  );
}
