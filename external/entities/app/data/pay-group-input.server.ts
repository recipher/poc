import { z } from "zod";

import {
  daysMessage,
  mostPayGroupNameCharacters,
  oneOf,
  payGroupMessages as messages,
} from "../lib/pay-group-checks";
import {
  isCounted,
  mostDayOfMonth,
  monthPlacements,
  payDateRuleKinds,
  payFrequencies,
  payPeriodDays,
  weekdayPlacements,
  weekdays,
  type PayDateRule,
  type PaySchedule,
} from "../lib/pay-groups";

/** A field another may make meaningless: blank or missing is none. */
const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

/** A whole number from 1 to `most`, as a form sends one. */
const wholeNumber = (most: number, error: string) =>
  z
    .string({ error })
    .trim()
    .regex(/^\d+$/, { error })
    .transform(Number)
    .pipe(z.number().min(1, { error }).max(most, { error }));

/** The fields as the form sends them, each checked on its own. */
const payGroupFieldsInput = z.object({
  payGroupName: z
    .string({ error: messages.name })
    .trim()
    .min(1, messages.name)
    .max(mostPayGroupNameCharacters, messages.shorterName),
  frequency: z.enum(payFrequencies, { error: messages.frequency }),
  periodStart: optional,
  ruleKind: z.enum(payDateRuleKinds, { error: messages.ruleKind }),
  ruleDays: optional,
  ruleWeekday: optional,
  ruleWeekdayPlacement: optional,
  ruleDay: optional,
  ruleMonth: optional,
});

type PayGroupFieldsInput = z.output<typeof payGroupFieldsInput>;

/** The fields each kind of Pay date rule takes, checked for `frequency`. */
const ruleParameters = (frequency: (typeof payFrequencies)[number]) => ({
  "last-day": z.object({}),
  "days-before-end": z.object({
    ruleDays: wholeNumber(payPeriodDays[frequency], daysMessage(frequency)),
  }),
  "days-after-end": z.object({
    ruleDays: wholeNumber(payPeriodDays[frequency], daysMessage(frequency)),
  }),
  weekday: z.object({
    ruleWeekday: z.enum(weekdays, { error: messages.weekday }),
    ruleWeekdayPlacement: z.enum(weekdayPlacements, {
      error: messages.weekdayPlacement,
    }),
  }),
  "day-of-month": z.object({
    ruleDay: wholeNumber(mostDayOfMonth, messages.day),
    ruleMonth: z.enum(monthPlacements, { error: messages.month }),
  }),
});

/** The Pay date rule `fields` hold, once they're known to be valid. */
function ruleOf(fields: PayGroupFieldsInput): PayDateRule {
  switch (fields.ruleKind) {
    case "last-day":
      return { kind: "last-day" };
    case "days-before-end":
    case "days-after-end":
      return { kind: fields.ruleKind, days: Number(fields.ruleDays) };
    case "weekday":
      return {
        kind: "weekday",
        weekday: oneOf(weekdays, fields.ruleWeekday)!,
        placement: oneOf(weekdayPlacements, fields.ruleWeekdayPlacement)!,
      };
    case "day-of-month":
      return {
        kind: "day-of-month",
        day: Number(fields.ruleDay),
        month: oneOf(monthPlacements, fields.ruleMonth)!,
      };
  }
}

/**
 * What an Administrator submits for a Pay group, as the Pay group form
 * sends it, trimmed: its name, Pay frequency, period start, and Pay date
 * rule, its kind then its parameters. A period start counts only for a
 * counted frequency, which needs one; a rule's parameters count only for
 * its kind, which needs them all; N runs from 1 to one Pay period's length
 * for the frequency, and a day of the month is for Monthly only. The
 * action is the authority: it parses with this and returns its field
 * errors, each at its form field. Server only, so the browser gets no zod.
 */
export const payGroupInput = payGroupFieldsInput
  .superRefine(
    (fields, ctx) => {
      // Run even when a field is wrong, so every error shows at once: the
      // frequency and kind are then only what's known of them.
      const frequency = oneOf(payFrequencies, fields.frequency as string);
      const kind = oneOf(payDateRuleKinds, fields.ruleKind as string);
      if (!frequency || !kind) {
        if (kind && kind !== "days-before-end" && kind !== "days-after-end") {
          report(ctx, ruleParameters("monthly")[kind].safeParse(fields));
        }
        return;
      }
      if (isCounted(frequency)) {
        report(
          ctx,
          z
            .object({
              periodStart: z.iso.date({ error: messages.periodStart }),
            })
            .safeParse(fields),
        );
      }
      if (kind === "day-of-month" && frequency !== "monthly") {
        ctx.addIssue({
          code: "custom",
          path: ["ruleKind"],
          message: messages.dayOfMonthMonthlyOnly,
        });
        return;
      }
      report(ctx, ruleParameters(frequency)[kind].safeParse(fields));
    },
    { when: () => true },
  )
  .transform((fields): PayGroupInput => ({
    name: fields.payGroupName,
    frequency: fields.frequency,
    periodStart: isCounted(fields.frequency) ? fields.periodStart! : null,
    rule: ruleOf(fields),
  }));

/** Adds a sub-schema's issues to `ctx`, at their fields. */
function report(
  ctx: z.RefinementCtx,
  parsed: { success: boolean; error?: z.ZodError },
) {
  for (const issue of parsed.error?.issues ?? []) {
    ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  }
}

/**
 * A Pay group's fields, parsed: its name and Pay schedule, what adding a
 * Legal Entity with its first Pay group takes, and adding or editing one.
 */
export interface PayGroupInput extends PaySchedule {
  name: string;
}
