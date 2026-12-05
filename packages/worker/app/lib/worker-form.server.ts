import { data, redirect } from "react-router";

import {
  fieldErrors,
  workerInput,
  type WorkerErrors,
  type WorkerInput,
} from "../data/worker-input.server";

/** What the form shows when another Worker has the email. */
export const emailTaken: WorkerErrors = {
  email: "Another worker has this email",
};

/**
 * The Worker a form submitted, parsed, with the input as it came, or a 400
 * with each invalid field's error and that input, for the form to show again.
 */
export async function readWorker(
  request: Request,
): Promise<
  | { ok: true; input: WorkerInput; values: Record<string, string> }
  | { ok: false; response: ReturnType<typeof invalid> }
> {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const parsed = workerInput.safeParse(values);
  return parsed.success
    ? { ok: true, input: parsed.data, values }
    : { ok: false, response: invalid(fieldErrors(parsed.error), values) };
}

/** A 400 with each invalid field's error and the input, to show again. */
export function invalid(errors: WorkerErrors, values: Record<string, string>) {
  return data({ errors, values }, { status: 400 });
}

/** The Worker's detail page, keeping the list's search from the form's URL. */
export function toWorker(request: Request, id: string) {
  return redirect(`/workers/${id}${new URL(request.url).search}`);
}
