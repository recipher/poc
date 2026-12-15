/**
 * Leave counted per Arrival (ADR 0083, 0084), as the pages and the data
 * share it: a Window by dates, and where one per-Arrival setting gives
 * less than another. Pure and client-safe.
 */
import { expiryDateOf } from "./carry-overs.ts";
import { addDays, shortDayText } from "./days.ts";
import {
  arrivalAmountText,
  blocksText,
  windowClosesText,
  windowOpensText,
  type ArrivalSetting,
  type WindowSetting,
} from "./policies.ts";

/** A Window by dates: its first and last days, inclusive, ISO. */
export interface WindowDates {
  first: string;
  last: string;
}

/**
 * The Window `window` makes of an Arrival's `date` (ISO): from its weeks
 * before, to the day before the anniversary its close comes to, worked
 * out as a Carry-over's expiry is, so a month end or a leap day clamps to
 * the shorter month's last day before the day comes off.
 */
export function windowOf(date: string, window: WindowSetting): WindowDates {
  const { count, unit } = window.closes;
  return {
    first: addDays(date, -7 * window.opensWeeksBefore),
    last:
      unit === "weeks"
        ? addDays(date, 7 * count - 1)
        : expiryDateOf(date, unit === "years" ? 12 * count : count)!,
  };
}

/** The date the dialog's example Window is worked out from. */
const exampleDate = "2027-03-10";

/**
 * A Window as an example in dates, as the settings dialog says it: "For a
 * child due 10 Mar 2027, leave may be taken from 23 Dec 2026 to 9 Mar
 * 2028."
 */
export function windowExampleText(window: WindowSetting) {
  const { first, last } = windowOf(exampleDate, window);
  return `For a child due ${shortDayText(exampleDate)}, leave may be taken from ${shortDayText(first)} to ${shortDayText(last)}.`;
}

/** An Allowance as the note says it, no limit included. */
const allowanceNoteText = (amount: number | null, setting: ArrivalSetting) =>
  amount === null
    ? "no limit but the Window"
    : arrivalAmountText(amount, setting.unit);

/**
 * Where `setting` gives less than `above`, the per-Arrival setting of the
 * layer above, a phrase for each: its Allowance, or that the Allowances
 * can't be compared where their units differ; its Allowance for two or
 * more children; its Window's opening and close; and its most Blocks.
 * Nothing when it gives as much or more. A note, never a refusal.
 */
export function arrivalLessThan(
  setting: ArrivalSetting,
  above: ArrivalSetting,
): string[] {
  const less: string[] = [];
  if (setting.unit !== above.unit) {
    less.push(
      `counts in ${setting.unit === "weeks" ? "weeks" : "Working days"}, not ${
        above.unit === "weeks" ? "weeks" : "Working days"
      }, so the Allowances can’t be compared`,
    );
  } else if (setting.allowance !== null) {
    if (above.allowance === null || setting.allowance < above.allowance) {
      less.push(
        `${allowanceNoteText(setting.allowance, setting)}, not ${allowanceNoteText(above.allowance, above)}`,
      );
    }
    const several = setting.allowanceForSeveral ?? setting.allowance;
    const severalAbove = above.allowanceForSeveral ?? above.allowance;
    const ownSeveral =
      setting.allowanceForSeveral !== null ||
      above.allowanceForSeveral !== null;
    if (ownSeveral && severalAbove !== null && several < severalAbove) {
      less.push(
        `${allowanceNoteText(several, setting)} for two or more children, not ${allowanceNoteText(severalAbove, above)}`,
      );
    }
  }
  if (setting.window.opensWeeksBefore < above.window.opensWeeksBefore) {
    less.push(
      `opens ${windowOpensText(setting.window)}, not ${windowOpensText(above.window)}`,
    );
  }
  if (
    windowOf(exampleDate, setting.window).last <
    windowOf(exampleDate, above.window).last
  ) {
    less.push(
      `closes ${windowClosesText(setting.window)}, not ${windowClosesText(above.window)}`,
    );
  }
  if (
    setting.mostBlocks !== null &&
    (above.mostBlocks === null || setting.mostBlocks < above.mostBlocks)
  ) {
    less.push(`${blocksText(setting)}, not ${blocksText(above)}`);
  }
  return less;
}
