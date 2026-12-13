/**
 * The Time off form as its component and its action share it: its fields,
 * what each says when it's wrong, and what the action answers. Client-safe.
 */
import type { Backdating, Family } from "./policies.ts";

/** The form's fields. */
export const timeOffFields = [
  "typeId",
  "firstDay",
  "lastDay",
  "half",
  "from",
  "to",
] as const;

/** A field of the form, or `form` for an error of the whole. */
export type TimeOffField = (typeof timeOffFields)[number] | "form";

/**
 * One day's Half days, as the form sends them in `half`: all day, the
 * morning or the afternoon.
 */
export const oneDayHalves = ["all", "morning", "afternoon"] as const;
/** Where a range starts, in `from`: the morning or the afternoon. */
export const rangeStarts = ["morning", "afternoon"] as const;
/** Where a range ends, in `to`: at the end of the day or at midday. */
export const rangeEnds = ["end", "midday"] as const;

/** What a field says when it's wrong. */
export const timeOffMessages = {
  typeId: "Choose a Type",
  firstDay: "Give a first day",
  lastDay: "Give a last day",
} as const;

/** The most an Approver's reason for a decision may say. */
export const mostReasonCharacters = 500;

/** A Type the form offers, with what its Effective Policy says of it. */
export interface OfferedType {
  id: string;
  name: string;
  family: Family;
  approval: boolean;
  backdating: Backdating;
}

/**
 * What the action answers the form: saved, or refused, with each wrong
 * field's error (`form` for one that belongs to no field) and what was
 * sent.
 */
export type TimeOffFormResult =
  | { intent: string; ok: true }
  | {
      intent: string;
      errors: Partial<Record<TimeOffField, string>>;
      values: Record<string, string>;
    };

/**
 * The Type a form starts with: an Absence Type for days already gone, as
 * reporting yesterday's sickness is the usual case, otherwise a Leave
 * Type; the first offered when there's none of that Family.
 */
export function defaultTypeOf(
  types: readonly OfferedType[],
  firstDay: string,
  today: string,
): OfferedType | undefined {
  const family = firstDay !== "" && firstDay < today ? "absence" : "leave";
  return types.find((type) => type.family === family) ?? types[0];
}
