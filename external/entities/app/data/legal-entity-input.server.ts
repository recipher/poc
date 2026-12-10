import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import {
  legalEntityMessages as messages,
  mostLegalNameCharacters,
  mostRegistrationNumberCharacters,
} from "../lib/legal-entity-checks";

/**
 * What an Administrator submits to add a Legal Entity, as the form sends it,
 * trimmed: whom it belongs to (`internal`, or an Account's id), its legal
 * name, its Country, its Payroll provider's id, and its registration
 * number, none when blank. The
 * action is the authority: it parses with this and returns its field
 * errors. Server only, so the browser gets no zod.
 */
export const legalEntityInput = z.object({
  belongsTo: z.string({ error: messages.belongsTo }).trim().min(1, {
    error: messages.belongsTo,
  }),
  legalName: z
    .string({ error: messages.legalName })
    .trim()
    .min(1, messages.legalName)
    .max(mostLegalNameCharacters, messages.shorterLegalName),
  country: z.enum(countries, { error: messages.country }),
  payrollProviderId: z
    .string({ error: messages.payrollProvider })
    .trim()
    .min(1, messages.payrollProvider),
  registrationNumber: z
    .string()
    .trim()
    .max(mostRegistrationNumberCharacters, messages.shorterRegistrationNumber)
    .optional()
    .transform((number) => number || null),
});

/** A Legal Entity's fields, parsed: what `addLegalEntity` takes. */
export type LegalEntityInput = z.output<typeof legalEntityInput>;

/**
 * What an Administrator submits to edit a Legal Entity: its fields but whom
 * it belongs to, which never changes. Anything else submitted is ignored.
 */
export const legalEntityEdit = legalEntityInput.omit({ belongsTo: true });

/** A Legal Entity's editable fields, parsed: what `editLegalEntity` takes. */
export type LegalEntityEdit = z.output<typeof legalEntityEdit>;

/**
 * The first error for each invalid field among `fields`, the fields of the
 * schema `error` came from.
 */
export function fieldErrors<F extends string>(
  error: z.ZodError,
  fields: readonly F[],
): FieldErrors<F> {
  const errors: FieldErrors<F> = {};
  for (const issue of error.issues) {
    const field = fields.find((field) => field === issue.path[0]);
    if (field) errors[field] ??= issue.message;
  }
  return errors;
}
