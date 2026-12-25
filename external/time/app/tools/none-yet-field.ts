import { z } from "zod";

import type { Balance } from "../lib/balances.ts";
import { shownIn } from "../lib/policies.ts";

/*
 * What `get_my_time_off` and `get_worker_leave` say of a Leave year that
 * gives nothing yet, such as a first part year in a Waiting period, or one
 * before they start (ADR 0104): from when there is any and how much, as its Balance card does.
 */

/** The sentence each Balance Tool's description gains of {@link noneYetField}. */
export const noneYetRule =
  "A Balance with `noneYet` gives nothing in that Leave year because a Waiting period runs past its end or they start after it: say there's none until `noneYet.until`, and how much from then, never that it's been used up. Leave can still be asked for, with a warning.";

/** The `note` sentence of a result with some {@link noneYetField}. */
export const noneYetNote =
  "`left` is 0 on a Balance with `noneYet` because none of it has started, not because it's used: say there's none until `noneYet.until`, and how much from then.";

/** Only on a Balance of a Leave year that gives nothing yet. */
export const noneYetField = {
  noneYet: z
    .object({
      until: z
        .string()
        .describe("The first day any is theirs, in a later Leave year."),
      amount: z
        .number()
        .optional()
        .describe(
          "What that Leave year gives. Left out where it rests on a Step after the next, which can't be seen.",
        ),
      earnedMonthly: z
        .literal(true)
        .optional()
        .describe(
          "`amount` is earned month by month from then, not all theirs that day.",
        ),
    })
    .optional()
    .describe("Only where the Leave year gives nothing yet."),
};

/** A Balance's {@link noneYetField}. */
export function noneYetFieldOf({
  noneYet,
  unit,
}: Balance): z.infer<z.ZodObject<typeof noneYetField>> {
  if (!noneYet) return {};
  const { from, days, earnedMonthly, beyondNextStep } = noneYet;
  return {
    noneYet: {
      until: from,
      ...(!beyondNextStep && { amount: shownIn(unit)(days) }),
      ...(earnedMonthly && { earnedMonthly }),
    },
  };
}
