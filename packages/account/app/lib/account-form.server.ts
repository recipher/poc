import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { noteFields } from "@poc/ui/lib/note";
import { data, redirect } from "react-router";
import type { z } from "zod";

import {
  accountInput,
  fieldErrors,
  memberInput,
  memberRolesInput,
  noteInput,
} from "../data/account-input.server";
import { accountFields, memberFields } from "./account-checks";
import { accountPath } from "./account-path";

export function readAccount(request: Request) {
  return read(request, accountInput, accountFields);
}

export function readNote(request: Request) {
  return read(request, noteInput, noteFields);
}

export function readMember(request: Request) {
  return read(request, memberInput, memberFields);
}

export function readMemberRoles(request: Request) {
  return read(request, memberRolesInput, memberFields);
}

/**
 * What `request`'s form submitted, parsed with `schema`, whose fields are
 * `fields`, or a 400. A field submitted more than once, as ticked boxes
 * are, holds its values joined with commas, as `useInlineChecks` gives
 * them.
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
    if (typeof value !== "string") continue;
    values[field] = field in values ? `${values[field]},${value}` : value;
  }
  const parsed = schema.safeParse(values);
  return parsed.success
    ? { ok: true, input: parsed.data }
    : {
        ok: false,
        response: invalid(fieldErrors(parsed.error, fields), values),
      };
}

export function invalid<F extends string>(
  errors: FieldErrors<F>,
  values: Record<string, string>,
) {
  return data({ errors, values }, { status: 400 });
}

export function toAccount(request: Request, id: string) {
  return redirect(accountPath(request, id));
}
