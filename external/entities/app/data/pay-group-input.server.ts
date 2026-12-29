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

const optional = z
  .string()
  .trim()
  .optional()
  .transform((value) => value || undefined);

const wholeNumber = (most: number, error: string) =>
  z
    .string({ error })
    .trim()
    .regex(/^\d+$/, { error })
    .transform(Number)
    .pipe(z.number().min(1, { error }).max(most, { error }));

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

function report(
  ctx: z.RefinementCtx,
  parsed: { success: boolean; error?: z.ZodError },
) {
  for (const issue of parsed.error?.issues ?? []) {
    ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  }
}

export interface PayGroupInput extends PayDateStructure {
  name: string;
  payrollProviderId: string | null;
  milestoneSetId: string | null;
}
