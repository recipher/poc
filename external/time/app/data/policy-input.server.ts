import { z } from "zod";

import {
  arrivalUnits,
  carryOverExpiryMonths,
  doesNotCount,
  families,
  mostAllowance,
  mostBackdatingDays,
  mostBlocksLimit,
  mostProtectedMonths,
  protectorField,
  mostTypeNameCharacters,
  mostWindowClose,
  mostWindowOpensWeeks,
  policyMessages as messages,
  settingsFields,
  settingsValues,
  timesheetStates,
  isStandardDay,
  windowCloseUnits,
  type ArrivalUnit,
  type Holidays,
  type Protector,
  type Timesheet,
  type TypeSettings,
  type WindowCloseUnit,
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

/** Whether `value` is a whole or half number from 0 to `most`. */
const inHalves = (value: number | undefined, most = mostAllowance) =>
  value !== undefined &&
  Number.isInteger(value * 2) &&
  value >= 0 &&
  value <= most;

/** Whether `value` is a whole number from `least` to `most`. */
const wholeIn = (value: number | undefined, least: number, most: number) =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= least &&
  value <= most;

/**
 * What an Administrator submits to set all of a Type's settings in a
 * Policy: `counts`, `none`, `leaveYear` or `arrival`. For any but a Type
 * counted per Arrival, `approval` ticked or not and `backdating` `none`,
 * `days` with `backdatingDays`, or `unlimited`; per Leave year, its
 * `allowance` in whole and half days, 0 allowed, its carry-over rule and
 * its protecting Types, a field for each by `protectorField`;
 * per Arrival, its unit, Allowance (unless `noLimit`), another for two or
 * more children (when `several`), Window and most Blocks (when
 * `blocksLimited`). A Type counted per Arrival always needs approval and
 * is backdated without limit, whatever's sent.
 */
export const typeSettingsInput = z
  .preprocess(
    (values) => ({
      ...(values as object),
      protectedBy: protectorsSent(values),
    }),
    z.object({
      counts: z.enum(["none", "leaveYear", "arrival"], {
        error: messages.counts,
      }),
      approval: ticked,
      backdating: z.enum(["none", "days", "unlimited"]).optional(),
      backdatingDays: typedNumber,
      allowance: typedNumber,
      carriesOver: ticked,
      carryOverCap: typedNumber,
      carryOverExpiry: z.string().optional(),
      deficitCarries: ticked,
      arrivalUnit: z.enum(arrivalUnits).optional(),
      noLimit: ticked,
      arrivalAllowance: typedNumber,
      several: ticked,
      arrivalAllowanceForSeveral: typedNumber,
      windowOpensWeeks: typedNumber,
      windowCloses: typedNumber,
      windowClosesUnit: z.enum(windowCloseUnits).optional(),
      blocksLimited: ticked,
      mostBlocks: typedNumber,
      protectedBy: z.array(
        z.object({ typeId: z.string(), expiry: z.string() }),
      ),
    }),
  )
  .superRefine((input, ctx) => {
    const issue = (field: (typeof settingsFields)[number], message: string) =>
      ctx.addIssue({ code: "custom", path: [field], message });
    if (input.counts === "arrival") {
      arrivalIssues(input, issue);
      return;
    }
    const { backdating, backdatingDays, counts, allowance } = input;
    if (backdating === undefined) issue("backdating", messages.backdating);
    if (
      backdating === "days" &&
      !wholeIn(backdatingDays, 1, mostBackdatingDays)
    ) {
      issue("backdatingDays", messages.backdatingDays);
    }
    if (counts === "none") return;
    if (!inHalves(allowance)) issue("allowance", messages.allowance);
    if (
      input.protectedBy.some(
        ({ expiry }) => protectedMonthsOf(expiry) === undefined,
      )
    ) {
      issue("protectedBy", messages.protectedBy);
    }
    if (!input.carriesOver) return;
    const cap = input.carryOverCap;
    if (!(inHalves(cap) && cap! >= 0.5)) {
      issue("carryOverCap", messages.carryOverCap);
    }
    if (expiryMonthsOf(input.carryOverExpiry) === undefined) {
      issue("carryOverExpiry", messages.carryOverExpiry);
    }
  })
  .transform((input): TypeSettings => {
    if (input.counts === "arrival") {
      return {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: input.arrivalUnit!,
          allowance: input.noLimit ? null : input.arrivalAllowance!,
          allowanceForSeveral:
            input.noLimit || !input.several
              ? null
              : input.arrivalAllowanceForSeveral!,
          window: {
            opensWeeksBefore: input.windowOpensWeeks ?? 0,
            closes: {
              count: input.windowCloses!,
              unit: input.windowClosesUnit!,
            },
          },
          mostBlocks: input.blocksLimited ? input.mostBlocks! : null,
        },
      };
    }
    const { approval, backdating, backdatingDays, allowance } = input;
    return {
      approval,
      backdating: backdating === "days" ? backdatingDays! : backdating!,
      counting:
        input.counts === "none"
          ? doesNotCount
          : {
              per: "leaveYear",
              allowance: allowance!,
              carryOver: {
                ...(input.carriesOver
                  ? {
                      cap: input.carryOverCap!,
                      expiryMonths: expiryMonthsOf(input.carryOverExpiry)!,
                    }
                  : { cap: null, expiryMonths: null }),
                deficitCarries: input.deficitCarries,
                protectedBy: input.protectedBy.map(
                  ({ typeId, expiry }): Protector => ({
                    typeId,
                    expiryMonths: protectedMonthsOf(expiry)!,
                  }),
                ),
              },
            },
    };
  });

/**
 * What's wrong with a per-Arrival setting, each said to `issue`: its unit,
 * its Allowances, in whole weeks or whole and half days, its Window's
 * opening, from 0 to 52 weeks, and close, required and at most 18 years
 * after, and its most Blocks.
 */
function arrivalIssues(
  input: {
    arrivalUnit?: ArrivalUnit;
    noLimit: boolean;
    arrivalAllowance?: number;
    several: boolean;
    arrivalAllowanceForSeveral?: number;
    windowOpensWeeks?: number;
    windowCloses?: number;
    windowClosesUnit?: WindowCloseUnit;
    blocksLimited: boolean;
    mostBlocks?: number;
  },
  issue: (field: (typeof settingsFields)[number], message: string) => void,
) {
  const unit = input.arrivalUnit;
  if (unit === undefined) issue("arrivalUnit", messages.arrivalUnit);
  const amount = (value: number | undefined) =>
    unit === "weeks" ? wholeIn(value, 0, mostAllowance) : inHalves(value);
  const amountMessage =
    unit === "weeks" ? messages.arrivalWeeks : messages.allowance;
  if (!input.noLimit) {
    if (!amount(input.arrivalAllowance)) {
      issue("arrivalAllowance", amountMessage);
    }
    if (input.several && !amount(input.arrivalAllowanceForSeveral)) {
      issue("arrivalAllowanceForSeveral", amountMessage);
    }
  }
  if (
    input.windowOpensWeeks !== undefined &&
    !wholeIn(input.windowOpensWeeks, 0, mostWindowOpensWeeks)
  ) {
    issue("windowOpensWeeks", messages.windowOpensWeeks);
  }
  const closesUnit = input.windowClosesUnit;
  if (closesUnit === undefined) {
    issue("windowClosesUnit", messages.windowClosesUnit);
  } else if (!wholeIn(input.windowCloses, 1, mostWindowClose[closesUnit])) {
    issue("windowCloses", messages.windowCloses);
  }
  if (input.blocksLimited && !wholeIn(input.mostBlocks, 1, mostBlocksLimit)) {
    issue("mostBlocks", messages.mostBlocks);
  }
}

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

/**
 * What an Administrator submits to set a Policy's Standard day, as
 * minutes: whole hours and whole minutes up to 59, coming to more than 0
 * and at most 24h, or both blank, `null`, to leave it to the layer above.
 */
export const standardDayInput = z
  .object({
    hours: z.string().optional(),
    minutes: z.string().optional(),
  })
  .transform(({ hours = "", minutes = "" }, ctx): number | null => {
    if (hours.trim() === "" && minutes.trim() === "") return null;
    // Blank as none; anything but a whole number as no number at all.
    const whole = (text: string) =>
      text.trim() === "" ? 0 : /^\d+$/.test(text.trim()) ? Number(text) : NaN;
    const m = whole(minutes);
    const total = whole(hours) * 60 + m;
    if (!(m <= 59) || !isStandardDay(total)) {
      ctx.addIssue({
        code: "custom",
        path: ["standardDay"],
        message: messages.standardDay,
      });
      return z.NEVER;
    }
    return total;
  });

/** `text` parsed as JSON, or `undefined` when it isn't. */
function json(text: unknown) {
  if (typeof text !== "string") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** A Type's settings as their form's fields, or none when they're malformed. */
function asSettingsValues(settings: unknown) {
  try {
    return settingsValues(settings as TypeSettings);
  } catch {
    return {};
  }
}

/**
 * What an Administrator submits to add a Policy set up in one go: its
 * setup as JSON, each part checked as its own form's fields would be. A
 * Type's settings are checked as their form would send them.
 */
export const policySetupInput = z.preprocess(
  json,
  z.object({
    leaveYear: leaveYearInput.nullable(),
    holidays: z
      .preprocess(
        (holidays) =>
          holidays === null
            ? null
            : {
                holidays: (holidays as Partial<Holidays>)?.kind,
                holidaysTypeId: (holidays as { typeId?: string })?.typeId,
              },
        holidaysInput.nullable(),
      )
      .nullable(),
    timesheet: z
      .preprocess(
        (timesheet) =>
          timesheet === null
            ? null
            : {
                timesheet: (timesheet as Partial<Timesheet>)?.state,
                timesheetFrom: (timesheet as { from?: string })?.from,
              },
        timesheetInput.nullable(),
      )
      .nullable(),
    entries: z.record(
      z.string(),
      z.union([
        z.literal("withdrawn"),
        z.preprocess(asSettingsValues, typeSettingsInput),
      ]),
    ),
  }),
);
