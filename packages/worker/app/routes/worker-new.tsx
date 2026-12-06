import { useLocation } from "react-router";

import { WorkerForm } from "../components/worker-form";
import { workerDataContext } from "../data/workers.server";
import {
  toastUnexpectedFailure,
  useSubmissionToast,
} from "../lib/submission-toast";
import {
  accountOptions,
  failed,
  invalid,
  readWorker,
  toWorker,
} from "../lib/worker-form.server";

import type { Route } from "./+types/worker-new";

export async function loader({ context }: Route.LoaderArgs) {
  return { accounts: await accountOptions(context.get(workerDataContext)) };
}

export async function action({ request, context }: Route.ActionArgs) {
  const submitted = await readWorker(request);
  if (!submitted.ok) return submitted.response;

  const added = await context.get(workerDataContext).addWorker(submitted.input);
  if (!added.ok) return invalid(failed(added.failure), submitted.values);
  return toWorker(request, added.value.id);
}

/** Keeps the form as it was, with an error toast, if the save fails. */
export async function clientAction({
  request,
  serverAction,
}: Route.ClientActionArgs) {
  const name = (await request.clone().formData()).get("name");
  return toastUnexpectedFailure(serverAction, `Couldn't save ${name}`);
}

export function meta() {
  return [{ title: "New worker" }];
}

/** A blank Worker to add, beside the list. */
export default function WorkerNew({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const { search } = useLocation();
  useSubmissionToast((submitted) => `Saved ${submitted.get("name")}`);

  return (
    <WorkerForm
      title="New worker"
      accounts={loaderData.accounts}
      invalid={actionData && "errors" in actionData ? actionData : undefined}
      cancelTo={{ pathname: "/", search }}
    />
  );
}
