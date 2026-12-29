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

export type FieldErrors<F extends string> = Partial<Record<F, string>>;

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

export function settingsErrors(
  error: z.ZodError,
): Partial<Record<string, string>> {
  const errors: Partial<Record<string, string>> = {};
  for (const { path, message } of error.issues) {
    errors[String(path[0])] ??= message;
  }
  return errors;
}

const typeName = z
  .string({ error: messages.typeName })
  .trim()
  .min(1, messages.typeName)
  .max(mostTypeNameCharacters, messages.shorterTypeName);

export const addTypeInput = z
  .object({
    typeName,
    family: z.enum(families, { error: messages.family }),
  })
  .transform(({ typeName, family }) => ({ name: typeName, family }));

export const renameTypeInput = z
  .object({ typeName })
  .transform(({ typeName }) => typeName);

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

function json(text: unknown) {
  if (typeof text !== "string") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function asSettingsValues(settings: unknown, inherited?: LeaveYearUnit) {
  try {
    return settingsValues(settings as TypeSettings, inherited ?? "days");
  } catch {
    return {};
  }
}

const checkedSettings = (settings: unknown, inherited?: LeaveYearUnit) =>
  typeSettingsInput.safeParse(asSettingsValues(settings, inherited)).data;

export const draftedSettings = (draft: string, inherited: LeaveYearUnit) =>
  checkedSettings(json(draft), inherited);

const newTypesInput = z.array(
  z.object({
    id: z.string().regex(ulid),
    name: typeName,
    family: z.enum(families),
  }),
);

const templateInput = z.object({
  code: z.string(),
  version: z.number().int().min(1),
});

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
