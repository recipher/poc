/**
 * Time off counted per Occasion (ADR 0103), as the pages and the data
 * share it: where one per-Occasion setting gives less than another, and
 * what pro-rating it gives. Pure and client-safe.
 */
import {
  amountText,
  type OccasionAmount,
  type OccasionUnit,
} from "./policies.ts";
import { oneDayProRateExample } from "./pro-rating.ts";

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
