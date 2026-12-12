import { mayCreate } from "@poc/fga/react-router.server";
import { data } from "react-router";

import { WorkerForm } from "../components/worker-form";
import { workerDataContext } from "../data/workers.server";
import { invalidIn, toastSubmission } from "../lib/submission-toast";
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

import type { Route } from "./+types/worker-new";

/**
 * The Accounts the User may add a Worker to, whether they must choose one
 * (anyone but an Administrator must), and the one to fill in: `?account=`,
 * as the Account's Workers tab gives it, if it's one of those choices. For
 * an Administrator, the Pay groups they may choose among. Not found without
 * `can_create` on `app:worker`.
 */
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

/**
 * Adds the Worker if FGA, asked with `HIGHER_CONSISTENCY`, says the User may
 * add Workers, to the Account chosen, or, only for an Administrator, to
 * none. Only an Administrator's gets the Pay group chosen.
 */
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

/**
 * Says it saved the Worker once it's saved, or keeps the form as it was,
 * with an error toast, if the save fails.
 */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  return toastSubmission(serverAction, request);
}

export function meta() {
  return [{ title: "New worker" }];
}

/**
 * A blank Worker to add, beside the list, with its Account filled in if
 * `?account=` gave one. Cancel keeps only the list's search.
 */
export default function WorkerNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const search = useListSearch();

  return (
    <WorkerForm
      title="New worker"
      accounts={loaderData.accounts}
      accountRequired={loaderData.accountRequired}
      accountId={loaderData.accountId}
      payGroups={loaderData.payGroups}
      invalid={invalidIn(actionData)}
      cancelTo={{ pathname: "/", search }}
    />
  );
}
