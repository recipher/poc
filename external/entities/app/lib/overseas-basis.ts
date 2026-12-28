import type { FieldErrors } from "@poc/ui/hooks/use-inline-checks";
import type { Country } from "@poc/ui/lib/countries";
import { isDate } from "@poc/ui/lib/date";

import { monthsAfter } from "./uk-days";

/**
 * The kinds of legal ground for sending files to a Payroll provider outside
 * the UK (ADR 0118): adequacy regulations for its Country, the UK's
 * international data transfer agreement, the EU's standard contractual
 * clauses with the UK Addendum, or other.
 */
export const overseasBasisKinds = [
  "adequacy",
  "idta",
  "scc-uk-addendum",
  "other",
] as const;
export type OverseasBasisKind = (typeof overseasBasisKinds)[number];

/** Each kind as the screens say it. */
export const overseasBasisKindNames: Record<OverseasBasisKind, string> = {
  adequacy: "Adequacy regulations",
  idta: "UK international data transfer agreement",
  "scc-uk-addendum": "EU standard clauses with the UK Addendum",
  other: "Other",
};

/** Whether `value` is an Overseas basis's kind. */
export const isOverseasBasisKind = (
  value: unknown,
): value is OverseasBasisKind =>
  overseasBasisKinds.includes(value as OverseasBasisKind);

/**
 * A Payroll provider's Overseas basis, as an Administrator recorded it. Its
 * `reference` and `note` never leave Entities.
 */
export interface OverseasBasis {
  kind: OverseasBasisKind;
  /** Where the agreement and its risk assessment are kept. */
  reference: string | null;
  note: string | null;
  /** The Country it was judged for. */
  country: Country;
  /** The last day, in the UK, it's in force. */
  reviewDate: string;
}

/** Whether a Payroll provider in `country` needs one: any not in the UK. */
export const needsOverseasBasis = (country: Country) => country !== "GB";

/** Whether `basis` is in force on `today`, to the end of its review date. */
export const isInForce = (
  { reviewDate }: Pick<OverseasBasis, "reviewDate">,
  today: string,
) => today <= reviewDate;

/** The latest review date one recorded on `today` may have. */
export const latestReviewDate = (today: string) => monthsAfter(today, 12);

/** Whether one recorded on `today` may have `reviewDate`. */
export const isReviewDateAllowed = (reviewDate: string, today: string) =>
  today <= reviewDate && reviewDate <= latestReviewDate(today);

/** The most characters a reference and a note hold, once trimmed. */
export const mostReferenceCharacters = 500;
export const mostNoteCharacters = 2000;

/** What the form says is wrong with a field, as the server says it too. */
export const overseasBasisMessages = {
  kind: "Choose a legal ground",
  reference: "Enter where the agreement and risk assessment are kept",
  shorterReference: `Keep the reference to ${mostReferenceCharacters} characters or fewer`,
  note: "Enter a note saying what the ground is",
  shorterNote: `Keep the note to ${mostNoteCharacters} characters or fewer`,
  reviewDate: "Choose a review date",
  reviewDateRange:
    "Choose a review date from today to 12 months ahead, at most",
} as const;

/** The fields the form submits, in its order, beside its `country`. */
export const overseasBasisFields = [
  "kind",
  "reference",
  "note",
  "reviewDate",
] as const;
export type OverseasBasisField = (typeof overseasBasisFields)[number];

/**
 * What's wrong with the form, on `today`, in the browser, before it's sent.
 * The server stays the authority.
 */
export function checkOverseasBasis(
  values: Record<string, string>,
  today: string,
): FieldErrors<OverseasBasisField> {
  const messages = overseasBasisMessages;
  const errors: FieldErrors<OverseasBasisField> = {};
  const { kind, reviewDate = "" } = values;
  const reference = values.reference?.trim() ?? "";
  const note = values.note?.trim() ?? "";
  if (!isOverseasBasisKind(kind)) errors.kind = messages.kind;
  if (!reference && isOverseasBasisKind(kind) && kind !== "adequacy") {
    errors.reference = messages.reference;
  } else if (reference.length > mostReferenceCharacters) {
    errors.reference = messages.shorterReference;
  }
  if (!note && kind === "other") errors.note = messages.note;
  else if (note.length > mostNoteCharacters) errors.note = messages.shorterNote;
  if (!isDate(reviewDate)) errors.reviewDate = messages.reviewDate;
  else if (!isReviewDateAllowed(reviewDate, today)) {
    errors.reviewDate = messages.reviewDateRange;
  }
  return errors;
}
