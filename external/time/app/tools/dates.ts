import { refuse, type ToolRefusal } from "@poc/tools";
import { z } from "zod";

import { addDays, dayNumber, isIsoDate } from "../lib/days.ts";

/** The most days one call may ask about: a year of them. */
const mostDays = 366;

/** A date a Tool takes, described to the model as `what`. */
const date = (what: string) =>
  z.string().refine(isIsoDate, "Not a YYYY-MM-DD date.").describe(what);

/** The days a Tool is asked about: from one date to another. */
export const daysAsked = {
  from: date("The first day, as YYYY-MM-DD."),
  to: date(`The last day, as YYYY-MM-DD: at most ${mostDays} days in all.`),
};

/** `input`, refused unless its days are in order and `mostDays` at most. */
export const inOrderAndFew = <
  Input extends z.ZodType<{ from: string; to: string }>,
>(
  input: Input,
) =>
  input
    .refine(({ from, to }) => from <= to, "`to` is before `from`.")
    .refine(
      ({ from, to }) => dayNumber(to) - dayNumber(from) < mostDays,
      `That's more than ${mostDays} days: ask for fewer.`,
    );

/**
 * What a Tool that works from today says of `today` in its description:
 * the Shell's context line gives the Assistant the User's date, an External
 * agent goes by its own (ADR 0101), and a Tool is told nothing of their time
 * zone.
 */
export const todayRule =
  "Always give `today`, the User's today: the date on their latest message or, if it has none, their own date as best you know it, as an ISO date. Without it, today is taken in UTC, which near midnight is not the User's own date.";

/** The User's own today, which Time's pages don't take: theirs is UTC's (ADR 0066). */
export const todayAsked = date(
  "The User's today, the date on their latest message or, if it has none, their own date as best you know it, as an ISO date such as 2026-12-18. Left out, today in UTC.",
).optional();

/**
 * Today for a Tool: the User's own, `asked`, where the model gave it, else
 * Time's `today`, UTC's. Refused when it could be no User's today: every
 * time zone's date is UTC's, the day before or the day after.
 */
export function todayOf(
  asked: string | undefined,
  today: string,
): string | ToolRefusal {
  if (asked === undefined) return today;
  return asked < addDays(today, -1) || asked > addDays(today, 1)
    ? refuse(
        `\`today\` is the User's today, the date on their latest message or, if it has none, their own date as best you know it, which is never more than a day from ${today}, today in UTC. Give that date, or leave \`today\` out.`,
      )
    : asked;
}
