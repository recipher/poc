import type { ComboboxOption } from "@poc/ui/components/combobox";
import { data, redirect } from "react-router";

import {
  fieldErrors,
  workerInput,
  type WorkerErrors,
  type WorkerInput,
} from "../data/worker-input.server";
import type { WorkerData, WorkerWithAccount } from "../data/workers.server";
import { workerPath } from "./worker-path";

/** What the form shows when another Worker has the email. */
export const emailTaken: WorkerErrors = {
  email: "Another worker has this email",
};

/** What the form shows when its Account can't be assigned any more. */
export const accountUnavailable: WorkerErrors = {
  accountId: "That account is no longer available",
};

/** What the form shows for a write's expected failure. */
export function failed(failure: "emailTaken" | "accountUnavailable") {
  return failure === "emailTaken" ? emailTaken : accountUnavailable;
}

/**
 * The Accounts the form offers, by name: every one a Worker may be assigned
 * to, plus `worker`'s current one, marked if it's Archived, or as "Unknown
 * account" if the Copy doesn't know it.
 */
export async function accountOptions(
  workers: WorkerData,
  worker?: WorkerWithAccount,
): Promise<ComboboxOption[]> {
  const options: ComboboxOption[] = (await workers.listAccounts()).map(
    ({ id, name }) => ({ value: id, label: name }),
  );
  const current = worker?.accountId;
  if (!current || options.some((option) => option.value === current)) {
    return options;
  }
  const account = worker.account;
  return [
    ...options,
    account
      ? { value: current, label: account.name, archived: account.archived }
      : { value: current, label: "Unknown account" },
  ].sort((a, b) => a.label.localeCompare(b.label, "en"));
}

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
  return redirect(workerPath(request, id));
}
