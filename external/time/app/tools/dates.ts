import { z } from "zod";

import { dayNumber, isIsoDate } from "../lib/days.ts";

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
