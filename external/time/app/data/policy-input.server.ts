import { z } from "zod";

import {
  families,
  mostAllowance,
  mostBackdatingDays,
  mostTypeNameCharacters,
  policyMessages as messages,
  type TypeSettings,
} from "../lib/policies";

/** Each wrong field's first error, by field, of `fields`. */
export type FieldErrors<F extends string> = Partial<Record<F, string>>;

/** `error`'s first message for each of `fields`. */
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

/** A Type's name, as the add and rename forms send it, trimmed. */
const typeName = z
  .string({ error: messages.typeName })
  .trim()
  .min(1, messages.typeName)
  .max(mostTypeNameCharacters, messages.shorterTypeName);

/** What an Administrator submits to add a Type: its name and Family. */
export const addTypeInput = z
  .object({
    typeName,
    family: z.enum(families, { error: messages.family }),
  })
  .transform(({ typeName, family }) => ({ name: typeName, family }));

/** What an Administrator submits to rename a Type. */
export const renameTypeInput = z
  .object({ typeName })
  .transform(({ typeName }) => typeName);

/** A ticked checkbox, as a form sends it: present or not. */
const ticked = z
  .string()
  .optional()
  .transform((value) => value !== undefined);

/** A number typed into a form, or nothing. */
const typedNumber = z
  .string()
  .optional()
  .transform((value) =>
    value === undefined || value.trim() === "" ? undefined : Number(value),
  );

/**
 * What an Administrator submits to set all of a Type's settings in a
 * Policy: `approval` and `counts` ticked or not, `backdating` `none`,
 * `days` with `backdatingDays`, or `unlimited`, and, when it counts, its
 * `allowance` in whole and half days, 0 allowed.
 */
export const typeSettingsInput = z
  .object({
    approval: ticked,
    backdating: z.enum(["none", "days", "unlimited"], {
      error: messages.backdating,
    }),
    backdatingDays: typedNumber,
    counts: ticked,
    allowance: typedNumber,
  })
  .superRefine(({ backdating, backdatingDays, counts, allowance }, ctx) => {
    if (
      backdating === "days" &&
      !(
        backdatingDays !== undefined &&
        Number.isInteger(backdatingDays) &&
        backdatingDays >= 1 &&
        backdatingDays <= mostBackdatingDays
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["backdatingDays"],
        message: messages.backdatingDays,
      });
    }
    if (
      counts &&
      !(
        allowance !== undefined &&
        Number.isInteger(allowance * 2) &&
        allowance >= 0 &&
        allowance <= mostAllowance
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["allowance"],
        message: messages.allowance,
      });
    }
  })
  .transform(
    ({ approval, backdating, backdatingDays, counts, allowance }) =>
      ({
        approval,
        backdating: backdating === "days" ? backdatingDays! : backdating,
        allowance: counts ? allowance! : null,
      }) satisfies TypeSettings,
  );

/** What an Administrator submits to set a Policy's Leave year. */
export const leaveYearInput = z.object({
  day: z.coerce
    .number({ error: messages.day })
    .int(messages.day)
    .min(1, messages.day)
    .max(28, messages.day),
  month: z.coerce
    .number({ error: messages.month })
    .int(messages.month)
    .min(1, messages.month)
    .max(12, messages.month),
});
