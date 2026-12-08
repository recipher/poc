import { z } from "zod";

/** The longest name a Holiday may have. */
export const maxNameLength = 100;

/** How far either side of its date a Holiday's Observed date may fall. */
export const maxObservedDays = 7;

const dayMs = 24 * 60 * 60 * 1000;

/** `iso`, a `YYYY-MM-DD` date, as UTC midnight's time. */
const timeOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

const realDate = "Enter a real date";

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
        .string({ error: "Enter a name" })
        .trim()
        .min(1, "Enter a name")
        .max(
          maxNameLength,
          `Keep the name to ${maxNameLength} characters or fewer`,
        ),
      date: z
        .string({ error: "Enter a date" })
        .trim()
        .min(1, "Enter a date")
        .pipe(z.iso.date({ error: realDate }))
        .refine((date) => Number(date.slice(0, 4)) === year, {
          error: `Enter a date in ${year}`,
        }),
      // "" or nothing for none.
      observed: z
        .string({ error: realDate })
        .trim()
        .optional()
        .transform((date) => date || null)
        .pipe(z.iso.date({ error: realDate }).nullable()),
      regions: z
        .array(z.string())
        .refine((chosen) => chosen.every((code) => known.has(code)), {
          error: "Choose only this Country's Regions",
        })
        .transform((chosen) => [...new Set(chosen)].sort()),
    })
    .superRefine(({ date, observed }, context) => {
      if (
        observed &&
        Math.abs(timeOf(observed) - timeOf(date)) > maxObservedDays * dayMs
      ) {
        context.addIssue({
          code: "custom",
          path: ["observed"],
          message: `Enter an observed date within ${maxObservedDays} days of the date`,
        });
      }
    })
    .transform((input) => ({
      ...input,
      // The same as the date is no Observed date at all.
      observed: input.observed === input.date ? null : input.observed,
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
