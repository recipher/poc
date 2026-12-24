/**
 * Time off counted per Occasion (ADR 0103), as the pages and the data
 * share it: what a Worker's Occasion holds, where one per-Occasion setting
 * gives less than another, and what pro-rating it gives. Pure and
 * client-safe.
 */
import {
  amountText,
  daysText,
  type DayUnit,
  type FullTimeWeek,
  fullTimeWeekText,
  hoursText,
  type OccasionAmount,
  type OccasionSetting,
  type OccasionUnit,
} from "./policies.ts";
import { proRatedAmount } from "./pro-rating.ts";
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
 * A Worker's Occasion as they and their Approvers see it: its date, the
 * setting it fixed, and what its Standing Time off (`standing`, Open
 * Absence to today) counts, in its unit, or in hours in minutes: taken,
 * booked and awaiting a decision.
 */
export interface OccasionShown {
  id: string;
  typeId: string;
  date: string;
  setting: FixedOccasionSetting;
  taken: number;
  booked: number;
  awaiting: number;
  standing: TimeOffSpan[];
}

/**
 * What an Occasion's Standing Time off counts, in words: "2 days taken · 1
 * day awaiting a decision", or "None taken".
 */
export const occasionTotalsText = ({
  setting: { unit },
  taken,
  booked,
  awaiting,
}: Pick<OccasionShown, "setting" | "taken" | "booked" | "awaiting">) =>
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

/** The days a week worked by the two Workers a pro-rating example is for. */
const exampleDays = [4, 6] as const;

/**
 * What pro-rating gives of `allowance` in `unit`, or of an amount not
 * given, to someone on 4 days and someone on 6, as the Type dialog says
 * it, against the Policy's `fullTimeWeek`, or where none is set a Working
 * week of Monday to Friday at the Standard day `standardDay`; or that
 * nobody's is pro-rated. Never capped at the Allowance, as a Leave year's
 * is. In hours, each of their days is as long as a full-time one.
 */
export function occasionProRateExample({
  proRate,
  allowance,
  unit,
  fullTimeWeek,
  standardDay,
}: {
  proRate: boolean;
  allowance: number | undefined;
  unit: DayUnit;
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
}) {
  if (!proRate) {
    return "Every Worker gets the whole Allowance, whatever their Working pattern.";
  }
  const against = `By their pattern on the Occasion’s date, against the Full-time week (${fullTimeWeekText(fullTimeWeek, standardDay)}).`;
  const uncapped = "Per Leave year, nobody gets more than the Allowance.";
  if (allowance === undefined) return `${against} ${uncapped}`;
  const week = fullTimeWeek ?? { days: 5, minutes: 5 * standardDay };
  const [fewer, more] = exampleDays.map((days) => ({
    week:
      unit === "hours"
        ? `${daysText(days)} (${hoursText((days * week.minutes) / week.days)})`
        : daysText(days),
    share: amountText(proRatedAmount(allowance, days / week.days, unit), unit),
  }));
  const where = fullTimeWeek
    ? ""
    : ", where the Working week is Monday to Friday";
  return `${against} Of ${amountText(allowance, unit)}, a Worker on ${fewer!.week} gets ${fewer!.share}, and one on ${more!.week} ${more!.share}${where}. ${uncapped}`;
}
