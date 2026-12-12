import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import { countries } from "@poc/ui/lib/countries";
import { z } from "zod";

import {
  legalEntityMessages as messages,
  mostLegalNameCharacters,
  mostRegistrationNumberCharacters,
} from "../lib/legal-entity-checks";
import { regionInput, regionOfCountry } from "./region-input.server";

/**
 * Each field Add takes, checked alone: Edit's are these less Belongs to,
 * which a refined schema can't `omit`.
 */
const legalEntityFieldsInput = z.object({
  belongsTo: z.string({ error: messages.belongsTo }).trim().min(1, {
    error: messages.belongsTo,
  }),
  legalName: z
    .string({ error: messages.legalName })
    .trim()
    .min(1, messages.legalName)
    .max(mostLegalNameCharacters, messages.shorterLegalName),
  country: z.enum(countries, { error: messages.country }),
  region: regionInput,
  payrollProviderId: z
    .string({ error: messages.payrollProvider })
    .trim()
    .min(1, messages.payrollProvider),
  operationsTeamId: z
    .string({ error: messages.operationsTeam })
    .trim()
    .min(1, messages.operationsTeam),
  registrationNumber: z
    .string()
    .trim()
    .max(mostRegistrationNumberCharacters, messages.shorterRegistrationNumber)
    .optional()
    .transform((number) => number || null),
});

/**
 * What an Administrator submits to add a Legal Entity, as the form sends it,
 * trimmed: whom it belongs to (`internal`, or an Account's id), its legal
 * name, its Country and optional Region within it, its Payroll provider's
 * id, its Operations team's id, and its registration number, none when blank. The action is the
 * authority: it parses with this and returns its field errors. Server only,
 * so the browser gets no zod.
 */
export const legalEntityInput = legalEntityFieldsInput.superRefine(
  ...regionOfCountry,
);

/** A Legal Entity's fields, parsed: what `addLegalEntity` takes. */
export type LegalEntityInput = z.output<typeof legalEntityInput>;

/**
 * What an Administrator submits to edit a Legal Entity: its fields but whom
 * it belongs to, which never changes. Anything else submitted is ignored.
 */
export const legalEntityEdit = legalEntityFieldsInput
  .omit({ belongsTo: true })
  .superRefine(...regionOfCountry);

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
