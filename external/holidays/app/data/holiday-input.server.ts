import { z } from "zod";

import { observedDate } from "../lib/dates.ts";
import {
  holidayMessages as messages,
  maxNameLength,
  observedTooFar,
} from "../lib/holiday-checks.ts";

/** What the form submitted, as it was typed and chosen. */
export interface HolidayValues {
  name?: string;
  date?: string;
  observed?: string;
  /** The chosen Regions' codes: none for nationwide. */
  regions: string[];
}

/** The Holiday's fields in a submitted form: one `regions` per Region. */
export function holidayValues(form: FormData): HolidayValues {
  const text = (field: string) => {
    const value = form.get(field);
    return typeof value === "string" ? value : undefined;
  };
  return {
    name: text("name"),
    date: text("date"),
    observed: text("observed"),
    regions: form
      .getAll("regions")
      .filter((value): value is string => typeof value === "string"),
  };
}

/**
 * What an Administrator submits to add a Holiday to a Country's `year`, or
 * edit one, as `holidayValues` reads it from the form. The action is the
 * authority: it parses with this and returns its field errors. Server only,
 * so the browser gets no zod.
 *
 * - Name: required, trimmed, at most 100 characters.
 * - Date: required, in `year`.
 * - Observed date: optional, within 7 days of the date either side, in
 *   any year; none when it's the date itself.
 * - Regions: each one of `regions`, the Country's Regions' codes; none for
 *   nationwide. Kept in code order, each once.
 */
export function holidayInput(year: number, regions: readonly string[]) {
  const known = new Set(regions);
  return z
    .object({
      name: z
        .string({ error: messages.name })
        .trim()
        .min(1, messages.name)
        .max(maxNameLength, messages.longName),
      date: z
        .string({ error: messages.date })
        .trim()
        .min(1, messages.date)
        .pipe(z.iso.date({ error: messages.realDate }))
        .refine((date) => Number(date.slice(0, 4)) === year, {
          error: messages.dateIn(year),
        }),
      // "" or nothing for none.
      observed: z
        .string({ error: messages.realDate })
        .trim()
        .optional()
        .transform((date) => date || null)
        .pipe(z.iso.date({ error: messages.realDate }).nullable()),
      regions: z
        .array(z.string())
        .refine((chosen) => chosen.every((code) => known.has(code)), {
          error: messages.regions,
        })
        .transform((chosen) => [...new Set(chosen)].sort()),
    })
    .superRefine(
      ({ date, observed }, context) => {
        if (observed && observedTooFar(date, observed)) {
          context.addIssue({
            code: "custom",
            path: ["observed"],
            message: messages.farObserved,
          });
        }
      },
      // Whenever the date and Observed date are each fine, though another
      // field isn't, so it's said at once, as the form says it.
      {
        when: ({ issues }) =>
          issues.every(
            ({ path }) => !["date", "observed"].includes(String(path?.[0])),
          ),
      },
    )
    .transform((input) => ({
      ...input,
      observed: observedDate(input.date, input.observed),
    }));
}

/** A Holiday's fields as an Administrator gives them, parsed. */
export type HolidayInput = z.output<ReturnType<typeof holidayInput>>;

/** Each invalid field's first error, by field. */
export type HolidayErrors = Partial<Record<keyof HolidayInput, string>>;

/** The first error for each invalid field. */
export function fieldErrors(error: z.ZodError): HolidayErrors {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0]);
    errors[field] ??= issue.message;
  }
  return errors;
}
