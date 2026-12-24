/**
 * Time off counted per Occasion (ADR 0103), as the pages and the data
 * share it: what a Worker's Occasion holds, where one per-Occasion setting
 * gives less than another, and what pro-rating it gives. Pure and
 * client-safe.
 */
import type { Author } from "@poc/db";

import { lastDayWithin } from "./days.ts";
import { blocksText, type Deadline, deadlineText } from "./deadlines.ts";
import {
  amountText,
  type FullTimeWeek,
  type OccasionAmount,
  type OccasionSetting,
  type OccasionUnit,
} from "./policies.ts";
import { oneDayProRateExample } from "./pro-rating.ts";
import type { CountedDay, TimeOffSpan } from "./time-off.ts";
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
 * booked and awaiting a decision; and those days themselves (`counted`).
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
  /** Each day `standing` counts, by date. */
  counted: CountedDay[];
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

/** A date two Deadlines are compared from. */
const exampleDate = "2027-03-10";

/**
 * Whether `deadline` leaves less time than `above`: it ends sooner, or on
 * the same day but to finish by where `above` is to start by.
 */
function isSooner(deadline: Deadline, above: Deadline) {
  const last = lastDayWithin(exampleDate, deadline);
  const lastAbove = lastDayWithin(exampleDate, above);
  return (
    last < lastAbove ||
    (last === lastAbove && deadline.by === "finish" && above.by === "start")
  );
}

/**
 * Where `gives` gives less than `above`, what the layer above gives, both
 * in `unit`, a phrase for each: its Allowance, no fixed amount being the
 * most a Type gives; a Deadline where `above` has none, or one that leaves
 * less time; and fewer Blocks. Nothing when it gives as much or more. A
 * note, never a refusal.
 */
export const occasionLessThan = (
  gives: OccasionAmount,
  above: OccasionAmount,
  unit: OccasionUnit,
): string[] => [
  ...allowanceLessThan(gives, above, unit),
  ...(gives.deadline === null
    ? []
    : above.deadline === null
      ? [`${deadlineText(gives.deadline)}, where it has no Deadline`]
      : isSooner(gives.deadline, above.deadline)
        ? [
            `${deadlineText(gives.deadline)}, not ${deadlineText(above.deadline)}`,
          ]
        : []),
  ...(gives.mostBlocks !== null &&
  (above.mostBlocks === null || gives.mostBlocks < above.mostBlocks)
    ? [`${blocksText(gives)}, not ${blocksText(above)}`]
    : []),
];

/** As `occasionLessThan`, of the Allowance alone. */
function allowanceLessThan(
  { allowance }: OccasionAmount,
  above: OccasionAmount,
  unit: OccasionUnit,
): string[] {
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
