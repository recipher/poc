import { z } from "zod";

import type { Balance } from "../lib/balances.ts";
import { shownIn } from "../lib/policies.ts";

/*
 * What `get_my_time_off` and `get_worker_leave` say of a Leave year that
 * gives nothing yet, such as a first part year in a Waiting period, or one
 * before they start (ADR 0104): from when there is any and how much, as its Balance card does.
 */

export const noneYetRule =
  "A Balance with `noneYet` gives nothing in that Leave year because a Waiting period runs past its end, they start after it, or its leave can be taken only from the next (`forNextYear`): say there's none until `noneYet.until`, and how much from then, never that it's been used up. Leave can still be asked for, with a warning.";

export const noneYetNote =
  "`left` is 0 on a Balance with `noneYet` because none of it has started, not because it's used: say there's none until `noneYet.until`, and how much from then.";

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
          "What that Leave year gives. Left out where it rests on a Step after the next, which can't be seen, or `forNextYear` says it.",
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

export function noneYetFieldOf({
  noneYet,
  unit,
}: Balance): z.infer<z.ZodObject<typeof noneYetField>> {
  if (!noneYet) return {};
  const { from, days, earnedMonthly, amountUntold } = noneYet;
  return {
    noneYet: {
      until: from,
      ...(!amountUntold && { amount: shownIn(unit)(days) }),
      ...(earnedMonthly && { earnedMonthly }),
    },
  };
}
