import { z } from "zod";

import { observedDate } from "../lib/dates.ts";
import {
  holidayMessages as messages,
  maxNameLength,
  observedTooFar,
} from "../lib/holiday-checks.ts";

export interface HolidayValues {
  name?: string;
  date?: string;
  observed?: string;
  regions: string[];
}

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

/** Server-only schema so the browser bundle does not pull in zod. */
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

export type HolidayInput = z.output<ReturnType<typeof holidayInput>>;

export type HolidayErrors = Partial<Record<keyof HolidayInput, string>>;

export function fieldErrors(error: z.ZodError): HolidayErrors {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0]);
    errors[field] ??= issue.message;
  }
  return errors;
}
