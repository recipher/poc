import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { data, redirect } from "react-router";
import type { z } from "zod";

import {
  accountInput,
  fieldErrors,
  noteInput,
} from "../data/account-input.server";
import { accountFields, noteFields } from "./account-checks";
import { accountPath } from "./account-path";

/**
 * The Account a form submitted, parsed, or a 400 with each invalid field's
 * error and the input as it came, for the form to show again.
 */
export function readAccount(request: Request) {
  return read(request, accountInput, accountFields);
}

/**
 * The Note a form submitted, parsed, or a 400 with its text's error and the
 * input as it came, for the form to show again.
 */
export function readNote(request: Request) {
  return read(request, noteInput, noteFields);
}

/**
 * What `request`'s form submitted, parsed with `schema`, whose fields are
 * `fields`, or a 400.
 */
async function read<T, F extends string>(
  request: Request,
  schema: z.ZodType<T>,
  fields: readonly F[],
): Promise<
  | { ok: true; input: T }
  | { ok: false; response: ReturnType<typeof invalid<F>> }
> {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const parsed = schema.safeParse(values);
  return parsed.success
    ? { ok: true, input: parsed.data }
    : {
        ok: false,
        response: invalid(fieldErrors(parsed.error, fields), values),
      };
}

/** A 400 with each invalid field's error and the input, to show again. */
function invalid<F extends string>(
  errors: FieldErrors<F>,
  values: Record<string, string>,
) {
  return data({ errors, values }, { status: 400 });
}

/**
 * The Account's detail page, keeping only the list's search from the form's
 * URL: the Workers tab's page stays behind.
 */
export function toAccount(request: Request, id: string) {
  return redirect(accountPath(request, id));
}
