import { data, redirect } from "react-router";

import {
  accountInput,
  fieldErrors,
  type AccountInput,
} from "../data/account-input.server";
import { keepListSearch } from "./search";

/**
 * The Account a form submitted, parsed, or a 400 with each invalid field's
 * error and the input as it came, for the form to show again.
 */
export async function readAccount(
  request: Request,
): Promise<
  | { ok: true; input: AccountInput }
  | { ok: false; response: ReturnType<typeof invalid> }
> {
  const values: Record<string, string> = {};
  for (const [field, value] of await request.formData()) {
    if (typeof value === "string") values[field] = value;
  }
  const parsed = accountInput.safeParse(values);
  return parsed.success
    ? { ok: true, input: parsed.data }
    : { ok: false, response: invalid(fieldErrors(parsed.error), values) };
}

function invalid(
  errors: ReturnType<typeof fieldErrors>,
  values: Record<string, string>,
) {
  return data({ errors, values }, { status: 400 });
}

/**
 * The Account's detail page, keeping only the list's search from the form's
 * URL: the Workers tab's page stays behind.
 */
export function toAccount(request: Request, id: string) {
  return redirect(
    `/accounts/${id}${keepListSearch(new URL(request.url).search)}`,
  );
}
