import { useLocation } from "react-router";

import { WorkerForm } from "../components/worker-form";
import { workerDataContext } from "../data/workers.server";
import {
  emailTaken,
  invalid,
  readWorker,
  toWorker,
} from "../lib/worker-form.server";

import type { Route } from "./+types/worker-new";

export async function action({ request, context }: Route.ActionArgs) {
  const submitted = await readWorker(request);
  if (!submitted.ok) return submitted.response;

  const added = await context.get(workerDataContext).addWorker(submitted.input);
  if (!added.ok) return invalid(emailTaken, submitted.values);
  return toWorker(request, added.value.id);
}

export function meta() {
  return [{ title: "New worker" }];
}

/** A blank Worker to add, beside the list. */
export default function WorkerNew({ actionData }: Route.ComponentProps) {
  const { search } = useLocation();

  return (
    <WorkerForm
      title="New worker"
      invalid={actionData}
      cancelTo={{ pathname: "/", search }}
    />
  );
}
