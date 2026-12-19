import { askFga } from "@poc/fga/react-router.server";
import type { ComboboxOption } from "@poc/ui/components/combobox";
import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { data, redirect, type RouterContextProvider } from "react-router";
import type { z } from "zod";

import {
  fieldErrors,
  noteInput,
  workerInput,
  type WorkerErrors,
} from "../data/worker-input.server";
import type {
  DatesOutOfOrder,
  PayGroupMismatch,
  WorkerData,
  WorkerWithAccount,
} from "../data/workers.server";
import { unknownCopy } from "./copies";
import { isAdministrator, mayAddWorkerTo } from "./worker-actions.server";
import {
  datesMessages,
  noteFields,
  workerFields,
  workerMessages,
  type WorkerField,
} from "./worker-checks";
import { workerPath } from "./worker-path";

/** What the form shows when another Worker has the email. */
export const emailTaken: WorkerErrors = {
  email: "Another worker has this email",
};

/** What the form shows when its Account can't be assigned any more. */
export const accountUnavailable: WorkerErrors = {
  accountId: "That account is no longer available",
};

/**
 * What the form shows when the Worker may not be paid in its Pay group,
 * as when the form's choices went stale.
 */
export const payGroupUnavailable: WorkerErrors = {
  payGroupId: "That pay group isn't available for them",
};

/**
 * What the form shows beside each field, the Country or the Account, whose
 * change the Worker's Pay group no longer fits, naming it.
 */
export function payGroupMismatch({
  payGroup,
  misfits,
}: PayGroupMismatch): WorkerErrors {
  const named = `Change or clear their pay group first: ${payGroup.name}, ${payGroup.legalName}`;
  const errors: WorkerErrors = {};
  if (misfits.includes("country")) {
    errors.country = `${named} is registered in another country`;
  }
  if (misfits.includes("account")) {
    errors.accountId = `${named} belongs to another account`;
  }
  return errors;
}

/** What the form shows when the Start date is moved past the Leaving date. */
export const startAfterLeaving: WorkerErrors = {
  startDate: datesMessages.startDate,
};

/** What the form shows when the Leaving date is set before the Start date. */
export const leavingBeforeStart: WorkerErrors = {
  leavingDate: datesMessages.leavingDate,
};

/** What the form shows for a write's expected failure. */
export function failed(
  failure:
    | "emailTaken"
    | "accountUnavailable"
    | "payGroupUnavailable"
    | DatesOutOfOrder,
) {
  return {
    emailTaken,
    accountUnavailable,
    payGroupUnavailable,
    startAfterLeaving,
    leavingBeforeStart,
  }[failure];
}

/**
 * The Accounts the form offers, by name: every one the request's User may
 * assign a Worker to (see `listAccounts`), plus `worker`'s current one.
 * Throws a 503 when FGA doesn't answer and nothing is cached.
 */
export async function accountOptions(
  context: Readonly<RouterContextProvider>,
  workers: WorkerData,
  worker?: WorkerWithAccount,
): Promise<ComboboxOption[]> {
  const options: ComboboxOption[] = (
    await askFga(context, (asker) => workers.listAccounts(asker))
  ).map(({ id, name }) => ({ value: id, label: name }));
  const current = worker?.accountId;
  if (!current || options.some((option) => option.value === current)) {
    return options;
  }
  return [...options, ...currentAccount(worker)].sort((a, b) =>
    a.label.localeCompare(b.label, "en"),
  );
}

/**
 * `worker`'s current Account as the form's only choice, for a User who may
 * not move it: marked if it's Archived, or as "Unknown account" if the Copy
 * doesn't know it. None if it has none.
 */
export function currentAccount(worker: WorkerWithAccount): ComboboxOption[] {
  const { accountId, account } = worker;
  if (!accountId) return [];
  return [
    account
      ? { value: accountId, label: account.name, archived: account.archived }
      : { value: accountId, label: unknownCopy.account },
  ];
}

/**
 * Whether the request's User may give a Worker the Account `accountId`
 * (`null` for none), asked with `HIGHER_CONSISTENCY`: `accountRequired`,
 * the form's error, for none unless they're an Administrator, and a 403
 * thrown for an Account they may not add a Worker to, which the form never
 * offers them. FGA's silence is a 503.
 */
export async function checkAccountChoice(
  context: Readonly<RouterContextProvider>,
  accountId: string | null,
): Promise<"ok" | "accountRequired"> {
  if (accountId === null) {
    return (await isAdministrator(context, { mutation: true }))
      ? "ok"
      : "accountRequired";
  }
  if (!(await mayAddWorkerTo(context, accountId))) {
    throw data(null, { status: 403 });
  }
  return "ok";
}

/** What the form shows when only an Administrator may leave out the Account. */
export const accountRequired: WorkerErrors = {
  accountId: workerMessages.accountId,
};

/**
 * The Worker a form submitted, parsed, with the input as it came, or a 400
 * with each invalid field's error and that input, for the form to show again.
 */
export function readWorker(request: Request) {
  return read(request, workerInput, workerFields);
}

/**
 * The Note a form submitted, parsed, with the input as it came, or a 400
 * with its text's error and that input, for the form to show again.
 */
export function readNote(request: Request) {
  return read(request, noteInput, noteFields);
}

/**
 * What `request`'s form submitted, parsed with `schema`, whose fields are
 * `fields`, with the input as it came, or a 400.
 */
async function read<T, F extends string>(
  request: Request,
  schema: z.ZodType<T>,
  fields: readonly F[],
): Promise<
  | { ok: true; input: T; values: Record<string, string> }
  | { ok: false; response: ReturnType<typeof invalid<F>> }
> {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const parsed = schema.safeParse(values);
  return parsed.success
    ? { ok: true, input: parsed.data, values }
    : {
        ok: false,
        response: invalid(fieldErrors(parsed.error, fields), values),
      };
}

/** A 400 with each invalid field's error and the input, to show again. */
export function invalid<F extends string = WorkerField>(
  errors: FieldErrors<F>,
  values: Record<string, string>,
) {
  return data({ errors, values }, { status: 400 });
}

/** The Worker's detail page, keeping the list's search from the form's URL. */
export function toWorker(request: Request, id: string) {
  return redirect(workerPath(request, id));
}
