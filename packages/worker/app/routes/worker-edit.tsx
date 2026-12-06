import { data, useLocation } from "react-router";

import { WorkerForm } from "../components/worker-form";
import { workerDataContext } from "../data/workers.server";
import { useSubmissionToast } from "../lib/submission-toast";
import {
  accountOptions,
  failed,
  invalid,
  readWorker,
  toWorker,
} from "../lib/worker-form.server";

import type { Route } from "./+types/worker-edit";

/** An Archived Worker is read-only, so its edit URL shows its detail page. */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const workers = context.get(workerDataContext);
  const worker = await workers.findWorker(params.id);
  if (!worker) throw data(null, { status: 404 });
  if (worker.archived) throw toWorker(request, worker.id);
  return { worker, accounts: await accountOptions(workers, worker) };
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const submitted = await readWorker(request);
  if (!submitted.ok) return submitted.response;

  const edited = await context
    .get(workerDataContext)
    .editWorker(params.id, submitted.input);
  if (!edited.ok) {
    if (
      edited.failure === "emailTaken" ||
      edited.failure === "accountUnavailable"
    ) {
      return invalid(failed(edited.failure), submitted.values);
    }
    // Archived since the form opened: it's read-only now, so show it as it is.
    if (edited.failure === "notFound") throw data(null, { status: 404 });
  }
  return toWorker(request, params.id);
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
  const { worker, accounts } = loaderData;
  const { search } = useLocation();
  useSubmissionToast((submitted) => `Saved ${submitted.get("name")}`);

  return (
    <WorkerForm
      title={`Edit ${worker.name}`}
      worker={worker}
      accounts={accounts}
      invalid={actionData}
      cancelTo={{ pathname: `/workers/${worker.id}`, search }}
    />
  );
}
