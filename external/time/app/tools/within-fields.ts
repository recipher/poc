import { z } from "zod";

import type { RollingCard } from "../lib/rolling-periods.ts";
import { rollingSpanText } from "../lib/rolling-setting.ts";
import { notCountedFieldOf, unitWords } from "./leave-year-fields.ts";
import { listOf } from "./lists.ts";

/*
 * What `get_my_time_off` and `get_worker_leave` say of a Type counted per
 * Rolling period (ADR 0103): a Balance read for today, as its card is, with
 * every date that changes. Named and described without that term, as the
 * model repeats what it reads.
 */

/** What a Balance for a Rolling period has beside its figures. */
export const withinField = {
  within: z
    .object({
      span: z
        .string()
        .describe('What the amount is for, such as "in any 12 months".'),
      asOf: z.string().describe("Today, which the Balance's figures are for."),
      open: z
        .object({ firstDay: z.string(), lastDay: z.string() })
        .nullable()
        .optional()
        .describe(
          "Only where the time starts with the first day taken: the dates today is in, or null when none has started.",
        ),
      later: listOf(
        z.object({
          firstDay: z.string(),
          lastDay: z.string(),
          left: z.number(),
        }),
      )
        .optional()
        .describe("Only with `open`: each that booked leave starts later."),
      changes: listOf(z.object({ on: z.string(), left: z.number() })).describe(
        "Every later date what's left changes, in order, with what's left from it.",
      ),
    })
    .optional()
    .describe(
      "Only on a Balance counted over a time of its own, not the Leave year.",
    ),
};

/** What {@link withinField} holds, on a Balance that has it. */
export type Within = NonNullable<
  z.infer<z.ZodObject<typeof withinField>>["within"]
>;

/** What the description says of {@link withinField}. */
export const withinRule = [
  'A Balance with `within` is counted over its `span`, not the Leave year. Whatever Leave year is asked about, its figures are what\'s left today, its `asOf`: say so. Word that time as `span` does ("in any 12 months"), and call it nothing else.',
  "For a later day, what's left is `left` of the last of its `changes` on or before that day, or the Balance's own `left` where there's none: never work it out any other way. Where a `total` is more than its `items`, the rest are at the result's `link`: give that for a day after the last listed.",
  "With `open`, the time starts with the first day taken: `open` is the dates today is in, null when none has started, and `later` those that booked leave starts. Leave on a day in none starts a new one, which leave already booked inside it then counts in too.",
  "Going over is allowed, with a warning on the request, and never refused.",
].join(" ");

/** The `note` sentence of a result with a Balance `within` such a time. */
export const withinNote = (cards: readonly unknown[], today: string) =>
  cards.length > 0 &&
  `Each Balance with \`within\` is as of today, ${today}, not for the Leave year: what's left stays as it is until the first of its \`changes\`, then goes by them. Asked about a later time, say what's left before that first date too. Going over is allowed, with a warning, and never refused.`;

/** Each of `cards`, read for `today`, as a Balance with {@link withinField}. */
export const withinBalancesOf = (
  cards: readonly RollingCard[],
  today: string,
) =>
  cards.map((card) => ({
    typeId: card.typeId,
    unit: unitWords[card.unit],
    ...notCountedFieldOf(card),
    entitlement: card.entitlement,
    taken: card.taken,
    booked: card.booked,
    awaiting: card.awaiting,
    left: card.left,
    within: {
      span: rollingSpanText(card),
      asOf: today,
      ...(card.runs === "forward" && {
        open: card.period
          ? { firstDay: card.period.start, lastDay: card.period.end }
          : null,
        later: {
          total: card.later.length,
          items: card.later.map(({ start, end, left }) => ({
            firstDay: start,
            lastDay: end,
            left,
          })),
        },
      }),
      changes: {
        total: card.changes.length,
        items: card.changes.map(({ on, left }) => ({ on, left })),
      },
    } satisfies Within,
  }));
