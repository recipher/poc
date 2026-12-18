import { z } from "zod";

import {
  daysMessage,
  firstOfMonthMessage,
  mostPayGroupNameCharacters,
  oneOf,
  payGroupMessages as messages,
} from "../lib/pay-group-checks";
import {
  isCounted,
  isCountedInMonths,
  isFirstOfMonth,
  mostDayOfMonth,
  monthPlacements,
  payDateRuleKinds,
  payFrequencies,
  payPeriodDays,
  takesDayOfMonth,
  weekdayPlacements,
  weekdays,
  type PayDateStructure,
  type PayFrequency,
} from "../lib/pay-groups";
import { payDateRuleOf } from "./pay-groups.server";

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
  // Blank or missing for "Same as legal entity".
  payGroupPayrollProviderId: optional,
  // Blank or missing for "Default".
  milestoneSetId: optional,
});

/**
 * The fields the kinds of Pay date rule take whose checks are the same for
 * every Pay frequency, so they're checked even when it's unknown.
 */
const anyFrequencyParameters = {
  "last-day": z.object({}),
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
};

/** The fields each kind of Pay date rule takes, checked for `frequency`. */
const ruleParameters = (frequency: PayFrequency) => {
  const days = z.object({
    ruleDays: wholeNumber(payPeriodDays[frequency], daysMessage(frequency)),
  });
  return {
    ...anyFrequencyParameters,
    "days-before-end": days,
    "days-after-end": days,
  };
};

/**
 * What an Administrator submits for a Pay group, as the Pay group form
 * sends it, trimmed: its name, Pay frequency, period start, Pay date
 * rule, its kind then its parameters, its own Payroll provider's id,
 * none (`null`) when it follows its Legal Entity's, and its own Milestone
 * set's id, none (`null`) when it follows the default. A period start counts only for a
 * counted frequency, which needs one; a rule's parameters count only for
 * its kind, which needs them all; N runs from 1 to one Pay period's length
 * for the frequency, and a day of the month is for Monthly, Quarterly,
 * Half-yearly and Annually only, whose Period start is the 1st of a month. The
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
          report(ctx, anyFrequencyParameters[kind].safeParse(fields));
        }
        return;
      }
      if (isCounted(frequency)) {
        const periodStart = z.iso.date({ error: messages.periodStart });
        report(
          ctx,
          z
            .object({
              periodStart: isCountedInMonths(frequency)
                ? periodStart.refine(isFirstOfMonth, {
                    error: firstOfMonthMessage(frequency),
                  })
                : periodStart,
            })
            .safeParse(fields),
        );
      }
      if (kind === "day-of-month" && !takesDayOfMonth(frequency)) {
        ctx.addIssue({
          code: "custom",
          path: ["ruleKind"],
          message: messages.dayOfMonthFrequencies,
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
    // Valid by now, so parsing its parameters again only types them.
    rule: payDateRuleOf({
      ruleKind: fields.ruleKind,
      ...ruleParameters(fields.frequency)[fields.ruleKind].parse(fields),
    }),
    payrollProviderId: fields.payGroupPayrollProviderId ?? null,
    milestoneSetId: fields.milestoneSetId ?? null,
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
 * A Pay group's fields, parsed: its name, the structure of its Pay dates,
 * its own Payroll provider's id, `null` when it follows its Legal
 * Entity's, and its own Milestone set's id, `null` when it follows the
 * default: what adding a Legal Entity with its first Pay group takes, and
 * adding or editing one.
 */
export interface PayGroupInput extends PayDateStructure {
  name: string;
  payrollProviderId: string | null;
  milestoneSetId: string | null;
}
