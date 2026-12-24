import { z } from "zod";

import type { Balance } from "../lib/balances.ts";
import { shownIn } from "../lib/policies.ts";
import { serviceDateText, serviceReasonText } from "../lib/steps-text.ts";

/*
 * What `get_my_time_off` and `get_worker_leave` say of an Allowance by Steps
 * (ADR 0105), as the opened Balance card does: the Length of service behind
 * it and only the next Step, never one after it, whichever Leave year is
 * asked for.
 */

/** The sentence each Balance Tool's description gains of {@link serviceField}. */
export const serviceRule =
  "A Balance with `service` is of a Type whose Allowance grows with length of service: asked why it's what it is, give the `why`; asked when there's more, give the `next`.";

/** A Balance's Length of service, only on a Type with Steps. */
export const serviceField = {
  service: z
    .object({
      allowance: z
        .number()
        .describe(
          "The Allowance for a full Leave year, before pro-rating or anything carried or adjusted.",
        ),
      why: z
        .string()
        .describe("The length of service behind it, and when it's reached."),
      serviceDate: z
        .string()
        .optional()
        .describe(
          "The Service date the length of service counts from, only where that's before the Start date.",
        ),
      next: z
        .object({
          allowance: z.number(),
          from: z
            .string()
            .describe("The first day of the Leave year it counts for."),
        })
        .nullable()
        .optional()
        .describe(
          "The next Step: null when none is to come. Left out where one after the next would follow, which can't be seen, and in a Leave year gone by.",
        ),
    })
    .optional()
    .describe("Only on a Type whose Allowance grows with length of service."),
};

/** A Balance's {@link serviceField}. */
export type ByService = z.infer<z.ZodObject<typeof serviceField>>;

/** The `note` sentences of a result with a Balance's {@link serviceField}, or one left out. */
const onlyNextNote =
  "The Allowance of a Type with `service` grows by Steps, and only the next one can be seen. Asked about one after it, or how much there will be further on than it, say you can only see the next: give no figure for later, and never say there are none.";

/**
 * Which of a Leave year's `balances` a Tool gives: not one whose Allowance
 * rests on a Step after the next, as its figures would tell it. One after
 * they leave stays, with nothing in it.
 */
export const withinNextStep = <Of extends Balance>(balances: readonly Of[]) =>
  balances.filter((balance) => !restsOnLaterStep(balance));

const restsOnLaterStep = ({ beyondNextStep, entitlement }: Balance) =>
  beyondNextStep === "allowance" && entitlement.days !== 0;

/** `balance`'s {@link serviceField} on `today`, to the Worker or `forApprover`. */
export function serviceFieldOf(
  { entitlement, unit, bounds, beyondNextStep }: Balance,
  { today, forApprover }: { today: string; forApprover: boolean },
): ByService {
  const { service, allowance } = entitlement;
  if (!service || beyondNextStep === "allowance") return {};
  const shown = shownIn(unit);
  const { next, serviceDate } = service;
  const why = [
    serviceReasonText({
      service,
      allowance,
      unit,
      yearStart: bounds.start,
      today,
      forApprover,
    }),
    serviceDateText(service),
  ];
  return {
    service: {
      allowance: shown(allowance),
      why: why.filter((sentence) => sentence !== undefined).join(" "),
      ...(serviceDate && { serviceDate }),
      ...(beyondNextStep !== "next" &&
        (next || bounds.end >= today) && {
          next: next
            ? { allowance: shown(next.allowance), from: next.countsFrom }
            : null,
        }),
    },
  };
}

/**
 * The `note` sentences of a result with Balances in the same Leave year as
 * `balances`, all of them, those {@link withinNextStep} leaves out named.
 */
export const serviceNotesOf = (balances: readonly Balance[]) => [
  ...(balances.some(({ entitlement }) => entitlement.service)
    ? [onlyNextNote]
    : []),
  ...balances
    .filter(restsOnLaterStep)
    .map(
      ({ type }) =>
        `${type.name} has no Balance here: what it gives in this Leave year rests on a Step after the next, which can't be seen. Say you can only see the next Step, and never that nothing is left.`,
    ),
];
