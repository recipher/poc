import { countries } from "@poc/ui/lib/countries";
import { isDate } from "@poc/ui/lib/date";
import { z } from "zod";

import {
  mostNoteCharacters,
  mostReferenceCharacters,
  overseasBasisKinds,
  overseasBasisMessages as messages,
} from "../lib/overseas-basis";

/** Text up to `most` characters, trimmed, or `null` for none. */
const optionalText = (most: number, message: string) =>
  z
    .string()
    .trim()
    .max(most, message)
    .default("")
    .transform((text) => text || null);

/**
 * What an Administrator submits to record a Payroll provider's Overseas
 * basis (ADR 0118), trimmed: its kind, reference, note and review date, and
 * the `country` the form showed. A reference may be left out only for
 * adequacy, and a note unless the kind is other. Whether the date is near
 * enough, and the Country still the provider's, is the data's to say.
 * Server only, so the browser gets no zod.
 */
export const overseasBasisInput = z
  .object({
    kind: z.enum(overseasBasisKinds, { error: messages.kind }),
    reference: optionalText(mostReferenceCharacters, messages.shorterReference),
    note: optionalText(mostNoteCharacters, messages.shorterNote),
    country: z.enum(countries),
    reviewDate: z
      .string({ error: messages.reviewDate })
      .refine(isDate, messages.reviewDate),
  })
  // zod skips this while a field is wrong; the browser shows those together.
  .superRefine(({ kind, reference, note }, ctx) => {
    if (kind !== "adequacy" && !reference) {
      ctx.addIssue({
        code: "custom",
        path: ["reference"],
        message: messages.reference,
      });
    }
    if (kind === "other" && !note) {
      ctx.addIssue({ code: "custom", path: ["note"], message: messages.note });
    }
  });

/** An Overseas basis, parsed: what `recordOverseasBasis` takes. */
export type OverseasBasisInput = z.output<typeof overseasBasisInput>;
