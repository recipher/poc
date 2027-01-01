import { askFga } from "@poc/fga/react-router.server";
import type { ComboboxOption } from "@poc/ui/components/combobox";
import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { noteFields } from "@poc/ui/lib/note";
import { data, redirect, type RouterContextProvider } from "react-router";
import type { z } from "zod";

import {
  fieldErrors,
  noteInput,
  workerInput,
  type WorkerErrors,
} from "../data/worker-input.server";
import type {
  PayGroupMismatch,
  WorkerData,
  WorkerWithAccount,
} from "../data/workers.server";
import { unknownCopy } from "./copies";
import { isAdministrator, mayAddWorkerTo } from "./worker-actions.server";
import {
  datesMessages,
  workerFields,
  workerMessages,
  type DatesOutOfOrder,
  type WorkerField,
} from "./worker-checks";
import { listPath, workerPath } from "./worker-path";

export const emailTaken: WorkerErrors = {
  email: "Another Worker has this email",
};

export const accountUnavailable: WorkerErrors = {
  accountId: "That Account is no longer available",
};

export const payGroupUnavailable: WorkerErrors = {
  payGroupId: "That Pay group isn't available for them",
};

export function payGroupMismatch({
  payGroup,
  misfits,
}: PayGroupMismatch): WorkerErrors {
  const named = `Change or clear their Pay group first: ${payGroup.name}, ${payGroup.legalName}`;
  const errors: WorkerErrors = {};
  if (misfits.includes("country")) {
    errors.country = `${named} is registered in another Country`;
  }
  if (misfits.includes("account")) {
    errors.accountId = `${named} belongs to another Account`;
  }
  return errors;
}

/** What the form shows for a write's expected failure. */
export function failed(
  failure:
    | "emailTaken"
    | "accountUnavailable"
    | "payGroupUnavailable"
    | DatesOutOfOrder,
): WorkerErrors {
  return {
    emailTaken,
    accountUnavailable,
    payGroupUnavailable,
    ...datesMessages,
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
 * not move it: marked if it's Archived, or as "Unknown Account" if the Copy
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

/** The Workers list, keeping its search from the form's URL. */
export function toList(request: Request) {
  return redirect(listPath(request));
}
