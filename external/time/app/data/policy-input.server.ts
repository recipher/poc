import { newId } from "@poc/db";
import { z } from "zod";

import { inheritsAmountsUnit } from "../lib/effective-policy";
import {
  type LeaveYearUnit,
  leaveYearUnits,
  families,
  type Holidays,
  mostTypeNameCharacters,
  type PolicyEntry,
  policyMessages as messages,
  type Timesheet,
  type TypeSettings,
} from "../lib/policies";
import { readSettings, settingsValues } from "../lib/type-settings/index";
import { ulid } from "../lib/ulid";
import {
  leaveYearInput,
  holidaysInput,
  timesheetInput,
} from "./policy-own-input.server";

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

/** `error`'s first message for each field of a Type's settings. */
export function settingsErrors(
  error: z.ZodError,
): Partial<Record<string, string>> {
  const errors: Partial<Record<string, string>> = {};
  for (const { path, message } of error.issues) {
    errors[String(path[0])] ??= message;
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

/**
 * What an Administrator submits to set all of a Type's settings in a
 * Policy, as each setting's own file in `lib/type-settings/` reads it.
 */
export const typeSettingsInput = z
  .record(z.string(), z.string())
  .transform((sent, ctx): TypeSettings => {
    const read = readSettings(sent, newId);
    if (read.ok) return read.settings;
    for (const [field, message] of Object.entries(read.errors)) {
      ctx.addIssue({ code: "custom", path: [field], message: message! });
    }
    return z.NEVER;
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
function asSettingsValues(settings: unknown, inherited?: LeaveYearUnit) {
  try {
    return settingsValues(settings as TypeSettings, inherited ?? "days");
  } catch {
    return {};
  }
}

/**
 * `settings`, malformed or not, checked as their form would send them, its
 * amounts in `inherited` where its unit is left to the layers above: nothing
 * where they aren't any.
 */
const checkedSettings = (settings: unknown, inherited?: LeaveYearUnit) =>
  typeSettingsInput.safeParse(asSettingsValues(settings, inherited)).data;

/**
 * The settings a Policy being set up has drafted for a Type, as JSON,
 * checked as `checkedSettings` does.
 */
export const draftedSettings = (draft: string, inherited: LeaveYearUnit) =>
  checkedSettings(json(draft), inherited);

/** The Types a setup adds, each with its id and, as `addTypeInput` has it, a name. */
const newTypesInput = z.array(
  z.object({
    id: z.string().regex(ulid),
    name: typeName,
    family: z.enum(families),
  }),
);

/** The template a setup was started from. */
const templateInput = z.object({
  code: z.string(),
  version: z.number().int().min(1),
});

/**
 * What an Administrator submits to add a Policy set up in one go: its
 * setup as JSON, each part checked as its own form's fields would be. A
 * Type's settings are checked as their form would send them, its amounts in
 * its `inheritedUnits` unit where it leaves its unit to the layers above:
 * refused where that isn't given, as a page from before it was sent doesn't.
 */
export const policySetupInput = z.preprocess(
  json,
  z
    .object({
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
      entries: z.record(z.string(), z.unknown()),
      inheritedUnits: z.record(z.string(), z.enum(leaveYearUnits)).default({}),
      newTypes: newTypesInput.optional(),
      template: templateInput.optional(),
    })
    .transform(({ entries: sent, inheritedUnits, ...setup }, ctx) => {
      const units = new Map(Object.entries(inheritedUnits));
      const entries: Record<string, PolicyEntry> = {};
      for (const [typeId, entry] of Object.entries(sent)) {
        const checked =
          entry === "withdrawn"
            ? entry
            : checkedSettings(entry, units.get(typeId));
        if (!checked || (inheritsAmountsUnit(checked) && !units.has(typeId))) {
          ctx.addIssue({ code: "custom", path: ["entries", typeId] });
          return z.NEVER;
        }
        entries[typeId] = checked;
      }
      return { ...setup, entries, inheritedUnits };
    }),
);
