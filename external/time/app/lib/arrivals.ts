/**
 * Leave counted per Arrival (ADR 0083, 0084), as the pages and the data
 * share it: a Window by dates, and where one per-Arrival setting gives
 * less than another. Pure and client-safe.
 */
import { expiryDateOf } from "./carry-overs.ts";
import { addDays, shortDayText } from "./days.ts";
import {
  arrivalAmountText,
  type ArrivalUnit,
  daysText,
  weeksText,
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

/** The two kinds of Arrival: a Birth, or a Placement for adoption. */
export const arrivalKinds = ["birth", "placement"] as const;

/** A kind of Arrival. */
export type ArrivalKind = (typeof arrivalKinds)[number];

/** The most children one Arrival may have. */
export const mostChildren = 9;

/**
 * An Arrival as the pages say it: its kind, how many children, its
 * expected date and, once it's in, its actual one.
 */
export interface ArrivalFacts {
  kind: ArrivalKind;
  children: number;
  expectedDate: string;
  actualDate: string | null;
}

/**
 * What leave counted for an Arrival comes to, in words: in weeks and days
 * for leave counted in weeks, whose `count` is calendar days ("1 week 5
 * days", never rounded); in days for leave counted in Working days. The
 * amount's size: a deficit reads as its days over.
 */
export function countedText(count: number, unit: ArrivalUnit) {
  const amount = Math.abs(count);
  if (unit === "days") return daysText(amount);
  const weeks = Math.floor(amount / 7);
  const days = amount % 7;
  if (weeks === 0) return daysText(days);
  return days === 0
    ? weeksText(weeks)
    : `${weeksText(weeks)} ${daysText(days)}`;
}

const childrenText = (children: number) =>
  children === 1
    ? ""
    : children === 2
      ? " of twins"
      : ` of ${children} children`;

/**
 * An Arrival in words: "Birth, due 10 Mar 2027", "Placement of twins,
 * expected 10 Mar 2027", "Birth of twins, 2 Mar 2027" once the actual date
 * is in.
 */
export function arrivalText(arrival: ArrivalFacts) {
  const kind = arrival.kind === "birth" ? "Birth" : "Placement";
  const date =
    arrival.actualDate !== null
      ? shortDayText(arrival.actualDate)
      : `${arrival.kind === "birth" ? "due" : "expected"} ${shortDayText(arrival.expectedDate)}`;
  return `${kind}${childrenText(arrival.children)}, ${date}`;
}

/**
 * The setting an Arrival fixed for a Type, and what its Standing Time off
 * of the Type counts, in the setting's unit.
 */
export interface FixedType {
  typeId: string;
  setting: ArrivalSetting;
  counted: number;
}

/**
 * A Worker's Arrival as the pages show it: its facts, whether it's
 * `shown`, holding some Standing Time off, and what it fixed for each
 * Type.
 */
export interface ArrivalShown extends ArrivalFacts {
  id: string;
  shown: boolean;
  types: FixedType[];
}

/** The date an Arrival's Windows run from: the actual one, else expected. */
export const arrivalDateOf = (arrival: {
  expectedDate: string;
  actualDate: string | null;
}) => arrival.actualDate ?? arrival.expectedDate;

/** The Window an Arrival's fixed `setting` gives it, by its date. */
export const arrivalWindowOf = (
  arrival: { expectedDate: string; actualDate: string | null },
  setting: Pick<ArrivalSetting, "window">,
): WindowDates => windowOf(arrivalDateOf(arrival), setting.window);

/**
 * The Allowance `setting` gives an Arrival of `children`, in the days its
 * leave counts: calendar days for weeks, seven to a week; Working days
 * otherwise. The one for two or more children where it sets one. `null`
 * for no limit but the Window.
 */
export function allowanceOf(setting: ArrivalSetting, children: number) {
  const amount =
    children > 1 && setting.allowanceForSeveral !== null
      ? setting.allowanceForSeveral
      : setting.allowance;
  if (amount === null) return null;
  return setting.unit === "weeks" ? amount * 7 : amount;
}

/** Which ends of new days fall outside a Window. */
export interface OutsideWindow {
  early: boolean;
  late: boolean;
}

/**
 * Whether the days `firstDay` to `lastDay` fall outside `window`: before
 * it opens (`early`) or after it closes (`late`). For a change of dates,
 * only days `was` didn't already cover count, so Time off left outside a
 * moved Window may stay. Nothing when none does.
 */
export function outsideWindowOf(
  { firstDay, lastDay }: { firstDay: string; lastDay: string },
  window: WindowDates,
  was?: { firstDay: string; lastDay: string },
): OutsideWindow | undefined {
  const newly = (from: string, to: string) =>
    from <= to &&
    (was === undefined || from < was.firstDay || to > was.lastDay);
  const dayBefore = addDays(window.first, -1);
  const dayAfter = addDays(window.last, 1);
  const early = newly(firstDay, lastDay < dayBefore ? lastDay : dayBefore);
  const late = newly(firstDay > dayAfter ? firstDay : dayAfter, lastDay);
  return early || late ? { early, late } : undefined;
}

/**
 * Days outside an Arrival's Window refused, in words: the Window's dates
 * and the day to start or end on.
 */
export function windowRefusalText(
  typeName: string,
  window: WindowDates,
  { early, late }: OutsideWindow,
) {
  const fix =
    early && late
      ? "Change both days."
      : early
        ? `Start on ${shortDayText(window.first)} or later.`
        : `End on ${shortDayText(window.last)} or earlier.`;
  return `${typeName} for this arrival can be taken from ${shortDayText(window.first)} to ${shortDayText(window.last)}. ${fix}`;
}

/**
 * What asking for `asking` leaves of an Arrival's `allowance` (in counted
 * days, `null` for no limit) once its Standing Time off of the Type has
 * `counted`, with the last day to take it, in words. A deficit is said,
 * never refused.
 */
export function arrivalLeavesText({
  unit,
  allowance,
  counted,
  asking,
  window,
}: {
  unit: ArrivalUnit;
  allowance: number | null;
  counted: number;
  asking: number;
  window: WindowDates;
}) {
  const by = shortDayText(window.last);
  if (allowance === null) return `No limit but the Window: take it by ${by}.`;
  const left = allowance - counted - asking;
  return left >= 0
    ? `Leaves ${countedText(left, unit)} of ${countedText(allowance, unit)}, to take by ${by}.`
    : `That’s ${countedText(left, unit)} more than the ${countedText(allowance, unit)} for this arrival, to take by ${by}.`;
}
