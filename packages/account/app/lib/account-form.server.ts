import { data, redirect } from "react-router";
import type { z } from "zod";

import {
  accountInput,
  fieldErrors,
  noteInput,
  type AccountErrors,
  type AccountInput,
  type NoteErrors,
  type NoteInput,
} from "../data/account-input.server";
import { accountPath } from "./account-path";

/**
 * The Account a form submitted, parsed, or a 400 with each invalid field's
 * error and the input as it came, for the form to show again.
 */
export function readAccount(request: Request) {
  return read<AccountInput, AccountErrors>(request, accountInput);
}

/**
 * The Note a form submitted, parsed, or a 400 with its text's error and the
 * input as it came, for the form to show again.
 */
export function readNote(request: Request) {
  return read<NoteInput, NoteErrors>(request, noteInput);
}

/** What `request`'s form submitted, parsed with `schema`, or a 400. */
async function read<T, E extends Partial<Record<string, string>>>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<
  | { ok: true; input: T }
  | { ok: false; response: ReturnType<typeof invalid<E>> }
> {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const parsed = schema.safeParse(values);
  return parsed.success
    ? { ok: true, input: parsed.data }
    : { ok: false, response: invalid(fieldErrors<E>(parsed.error), values) };
}

function invalid<E>(errors: E, values: Record<string, string>) {
  return data({ errors, values }, { status: 400 });
}

/**
 * The Account's detail page, keeping only the list's search from the form's
 * URL: the Workers tab's page stays behind.
 */
export function toAccount(request: Request, id: string) {
  return redirect(accountPath(request, id));
}
