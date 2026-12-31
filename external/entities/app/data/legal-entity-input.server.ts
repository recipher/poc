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

export const legalEntityInput = legalEntityFieldsInput.superRefine(
  ...regionOfCountry,
);

export type LegalEntityInput = z.output<typeof legalEntityInput>;

export const legalEntityEdit = legalEntityFieldsInput
  .omit({ belongsTo: true })
  .superRefine(...regionOfCountry);

/**
 * An edit by a member of the Payroll team operating it, who can't choose
 * which does (ADR 0127), so it names none.
 */
export const legalEntityTeamEdit = legalEntityFieldsInput
  .omit({ belongsTo: true, operationsTeamId: true })
  .superRefine(...regionOfCountry);

/** Without an Operations team, it keeps the one operating it. */
export type LegalEntityEdit = z.output<typeof legalEntityTeamEdit> & {
  operationsTeamId?: string;
};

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
