/**
 * Time off counted per Occasion (ADR 0103), as the pages and the data
 * share it: what a Worker's Occasion holds, where one per-Occasion setting
 * gives less than another, and what pro-rating it gives. Pure and
 * client-safe.
 */
import type { Author } from "@poc/db";

import {
  amountText,
  type FullTimeWeek,
  type OccasionAmount,
  type OccasionSetting,
  type OccasionUnit,
} from "./policies.ts";
import { oneDayProRateExample } from "./pro-rating.ts";
import type { TimeOffSpan } from "./time-off.ts";
import { countedText } from "./units.ts";

/**
 * The setting an Occasion fixed when it was made, with the Full-time week
 * its Allowance is pro-rated against, even where no Policy set one.
 */
export interface FixedOccasionSetting extends OccasionSetting {
  fullTimeWeek: FullTimeWeek;
}

/**
 * An Adjustment to an Occasion as the page gets it: signed counted days in
 * its unit, or in hours minutes, with a reason the Worker reads. An
 * Administrator's, never changed or removed.
 */
export interface OccasionAdjustment {
  id: string;
  amount: number;
  reason: string;
  /** When it was made, an ISO timestamp. */
  madeAt: string;
  madeBy: Author;
}

/**
 * A Worker's Occasion as they and their Approvers see it: its date, the
 * setting it fixed, the Adjustments made to it, oldest first, and what its
 * Standing Time off (`standing`, Open
 * Absence to today) counts, in its unit, or in hours in minutes: taken,
 * booked and awaiting a decision.
 */
export interface OccasionShown {
  id: string;
  typeId: string;
  date: string;
  setting: FixedOccasionSetting;
  adjustments: OccasionAdjustment[];
  taken: number;
  booked: number;
  awaiting: number;
  standing: TimeOffSpan[];
  /** Whether it takes no more, its Type no longer counting per Occasion. */
  takesNoMore?: boolean;
}

/** An Adjustment in words: "Added 2 days: “A long journey”." */
export const occasionAdjustmentText = (
  { amount, reason }: Pick<OccasionAdjustment, "amount" | "reason">,
  unit: OccasionUnit,
) =>
  `${amount < 0 ? "Took away" : "Added"} ${countedText(amount, unit)}: “${reason}”.`;

/**
 * What an Occasion's Standing Time off counts, in words: "2 days taken · 1
 * day awaiting a decision", or "None taken".
 */
export const occasionTotalsText = ({
  unit,
  taken,
  booked,
  awaiting,
}: Pick<OccasionShown, "taken" | "booked" | "awaiting"> & {
  unit: OccasionUnit;
}) =>
  (
    [
      [taken, "taken"],
      [booked, "booked"],
      [awaiting, "awaiting a decision"],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, how]) => `${countedText(count, unit)} ${how}`)
    .join(" · ") || "None taken";

/**
 * Where `gives` gives less than `above`, what the layer above gives, both
 * in `unit`, a phrase for each. No fixed amount is the most a Type gives.
 * Nothing when it gives as much or more. A note, never a refusal.
 */
export function occasionLessThan(
  gives: OccasionAmount,
  above: OccasionAmount,
  unit: OccasionUnit,
): string[] {
  const { allowance } = gives;
  if (allowance === null) return [];
  if (above.allowance === null) {
    return [`${amountText(allowance, unit)}, where it sets no fixed amount`];
  }
  return allowance < above.allowance
    ? [
        `${amountText(allowance, unit)}, not ${amountText(above.allowance, unit)}`,
      ]
    : [];
}

/** What pro-rating an Occasion's Allowance gives, as `oneDayProRateExample`. */
export const occasionProRateExample = (
  setting: Omit<Parameters<typeof oneDayProRateExample>[0], "on">,
) => oneDayProRateExample({ on: "on the Occasion’s date", ...setting });
