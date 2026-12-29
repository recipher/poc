import { countries } from "@poc/ui/lib/countries";
import { isDate } from "@poc/ui/lib/date";
import { z } from "zod";

import {
  mostNoteCharacters,
  mostReferenceCharacters,
  overseasBasisKinds,
  overseasBasisMessages as messages,
} from "../lib/overseas-basis";

const optionalText = (most: number, message: string) =>
  z
    .string()
    .trim()
    .max(most, message)
    .default("")
    .transform((text) => text || null);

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

export type OverseasBasisInput = z.output<typeof overseasBasisInput>;
