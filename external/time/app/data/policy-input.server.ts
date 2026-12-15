import { z } from "zod";

import {
  carryOverExpiryMonths,
  doesNotCount,
  families,
  mostAllowance,
  mostBackdatingDays,
  mostProtectedMonths,
  protectorField,
  mostTypeNameCharacters,
  policyMessages as messages,
  timesheetStates,
  type Holidays,
  type Protector,
  type Timesheet,
  type TypeSettings,
} from "../lib/policies";
import { isIsoDate } from "../lib/days";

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

/** The prefix of each protecting Type's field, before its id. */
const protectorPrefix = protectorField("");

/**
 * The protecting Types a form sends, one field for each ticked, named by
 * `protectorField`, holding how long it keeps Protected days as sent.
 */
const protectorsSent = (values: unknown) =>
  Object.entries(values as Record<string, unknown>).flatMap(
    ([field, expiry]) =>
      field.startsWith(protectorPrefix) && typeof expiry === "string"
        ? [{ typeId: field.slice(protectorPrefix.length), expiry }]
        : [],
  );

/**
 * How long a protecting Type keeps Protected days, as the form sends it:
 * `never`, `null`, or a whole number of months from 1 to 60; `undefined`
 * for anything else.
 */
function protectedMonthsOf(value: string) {
  if (value === "never") return null;
  const months = Number(value);
  return Number.isInteger(months) &&
    months >= 1 &&
    months <= mostProtectedMonths
    ? months
    : undefined;
}

/**
 * What an Administrator submits to set all of a Type's settings in a
 * Policy: `approval` and `counts` ticked or not, `backdating` `none`,
 * `days` with `backdatingDays`, or `unlimited`, and, when it counts, its
 * `allowance` in whole and half days, 0 allowed, its carry-over rule and
 * its protecting Types, a field for each by `protectorField`.
 */
export const typeSettingsInput = z
  .preprocess(
    (values) => ({
      ...(values as object),
      protectedBy: protectorsSent(values),
    }),
    z.object({
      approval: ticked,
      backdating: z.enum(["none", "days", "unlimited"], {
        error: messages.backdating,
      }),
      backdatingDays: typedNumber,
      counts: ticked,
      allowance: typedNumber,
      carriesOver: ticked,
      carryOverCap: typedNumber,
      carryOverExpiry: z.string().optional(),
      deficitCarries: ticked,
      protectedBy: z.array(
        z.object({ typeId: z.string(), expiry: z.string() }),
      ),
    }),
  )
  .superRefine((input, ctx) => {
    const { backdating, backdatingDays, counts, allowance } = input;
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
    if (
      counts &&
      input.protectedBy.some(
        ({ expiry }) => protectedMonthsOf(expiry) === undefined,
      )
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["protectedBy"],
        message: messages.protectedBy,
      });
    }
    if (!counts || !input.carriesOver) return;
    const cap = input.carryOverCap;
    if (!(
      cap !== undefined &&
      Number.isInteger(cap * 2) &&
      cap >= 0.5 &&
      cap <= mostAllowance
    )) {
      ctx.addIssue({
        code: "custom",
        path: ["carryOverCap"],
        message: messages.carryOverCap,
      });
    }
    if (expiryMonthsOf(input.carryOverExpiry) === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["carryOverExpiry"],
        message: messages.carryOverExpiry,
      });
    }
  })
  .transform(
    ({
      approval,
      backdating,
      backdatingDays,
      counts,
      allowance,
      carriesOver,
      carryOverCap,
      carryOverExpiry,
      deficitCarries,
      protectedBy,
    }) =>
      ({
        approval,
        backdating: backdating === "days" ? backdatingDays! : backdating,
        counting: !counts
          ? doesNotCount
          : {
              per: "leaveYear",
              allowance: allowance!,
              carryOver: {
                ...(carriesOver
                  ? {
                      cap: carryOverCap!,
                      expiryMonths: expiryMonthsOf(carryOverExpiry)!,
                    }
                  : { cap: null, expiryMonths: null }),
                deficitCarries,
                protectedBy: protectedBy.map(
                  ({ typeId, expiry }): Protector => ({
                    typeId,
                    expiryMonths: protectedMonthsOf(expiry)!,
                  }),
                ),
              },
            },
      }) satisfies TypeSettings,
  );

/**
 * How long carried days last, as the form sends it: `never`, or a number
 * of months from 1 to 11; `undefined` for anything else. Nothing sent is
 * for good.
 */
function expiryMonthsOf(value: string | undefined) {
  if (value === undefined || value === "never") return null;
  const months = Number(value);
  return (carryOverExpiryMonths as readonly number[]).includes(months)
    ? months
    : undefined;
}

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

/**
 * What an Administrator submits to set a Policy's Holidays: `fixed`, or
 * `floating` with the id of the Type they're added to.
 */
export const holidaysInput = z
  .object({
    holidays: z.enum(["fixed", "floating"], { error: messages.holidays }),
    holidaysTypeId: z.string().optional(),
  })
  .superRefine(({ holidays, holidaysTypeId }, ctx) => {
    if (holidays === "floating" && !holidaysTypeId) {
      ctx.addIssue({
        code: "custom",
        path: ["holidaysTypeId"],
        message: messages.holidaysTypeId,
      });
    }
  })
  .transform(({ holidays, holidaysTypeId }): Holidays =>
    holidays === "fixed"
      ? { kind: "fixed" }
      : { kind: "floating", typeId: holidaysTypeId! },
  );

/**
 * What an Administrator submits to set a Policy's Timesheet: `off`,
 * `optional`, or `required` with the date it applies from, which may be in
 * the future.
 */
export const timesheetInput = z
  .object({
    timesheet: z.enum(timesheetStates, { error: messages.timesheet }),
    timesheetFrom: z.string().optional(),
  })
  .superRefine(({ timesheet, timesheetFrom }, ctx) => {
    if (timesheet === "required" && !isIsoDate(timesheetFrom ?? "")) {
      ctx.addIssue({
        code: "custom",
        path: ["timesheetFrom"],
        message: messages.timesheetFrom,
      });
    }
  })
  .transform(({ timesheet, timesheetFrom }): Timesheet =>
    timesheet === "required"
      ? { state: "required", from: timesheetFrom! }
      : { state: timesheet },
  );
