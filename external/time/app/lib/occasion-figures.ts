/**
 * An Occasion's figures (ADR 0103): one module that works out what it gives,
 * what's left of that and what leave asked for would leave, when read, from
 * the setting it fixed and the Worker's own facts, so the card, the form and
 * a request's card can't disagree; and each in words, which never say
 * "Occasion" or "Case". Pure and client-safe.
 */
import { blocksOf } from "./blocks.ts";
import { lastDayWithin, shortDayText } from "./days.ts";
import type { DeadlineKind } from "./deadlines.ts";
import type { FixedOccasionSetting, OccasionShown } from "./occasions.ts";
import {
  isSameAgain,
  mayBeSame,
  occasionAdjustmentText,
  occasionTotalsText,
} from "./occasions.ts";
import { allowanceOn } from "./pro-rating.ts";
import type { CountedDay, TimeOffSpan } from "./time-off.ts";
import { countedDaysPerUnit, countsEveryDay } from "./unit-facts.ts";
import { countedText, dayInUnit, signedCountedText } from "./units.ts";
import type { WorkingCalendar } from "./working-days.ts";
import type { WorkingPattern } from "./working-patterns.ts";

/**
 * What of the Worker an Occasion's figures follow, never stored with it:
 * their Start date, and their Working patterns, the whole dated series.
 */
export interface OccasionWorker {
  startDate: string;
  patterns: readonly WorkingPattern[];
}

/** A Worker as of `today`, which an Occasion's Deadline may be past. */
export interface OccasionWorkerToday extends OccasionWorker {
  today: string;
}

/** And their Working days (`calendar`), which join an Occasion's Blocks. */
export interface OccasionReader extends OccasionWorkerToday {
  calendar: WorkingCalendar;
}

/** What of an Occasion its figures are worked out from. */
export type OccasionCounted = Pick<
  OccasionShown,
  | "date"
  | "setting"
  | "adjustments"
  | "taken"
  | "booked"
  | "awaiting"
  | "standing"
  | "takesNoMore"
>;

/** One not made yet, on `date` by `setting`, which nothing counts against. */
export const occasionYetToMake = (
  date: string,
  setting: FixedOccasionSetting,
): OccasionCounted => ({
  date,
  setting,
  adjustments: [],
  taken: 0,
  booked: 0,
  awaiting: 0,
  standing: [],
});

/**
 * The Allowance `setting` fixed, unscaled, as its leave counts: calendar
 * days for weeks, seven to a week. `null` for no fixed amount.
 */
function countedAllowanceOf({
  unit,
  gives: { allowance },
}: FixedOccasionSetting): number | null {
  if (allowance === null) return null;
  return allowance * countedDaysPerUnit(unit);
}

/**
 * What an Occasion on `date` gives before its Adjustments, as its leave
 * counts (`countedAllowanceOf`), or `null` for no fixed amount: the
 * Allowance it fixed, where pro-rated scaled up as well as down by the
 * pattern in force on that date, or on the Worker's Start date if later.
 * Whole for a joiner or leaver, and never scaled in weeks or calendar days.
 */
export function occasionAllowanceOf(
  { date, setting }: Pick<OccasionCounted, "date" | "setting">,
  { startDate, patterns }: OccasionWorker,
): number | null {
  const { unit, proRate, fullTimeWeek } = setting;
  const allowance = countedAllowanceOf(setting);
  if (allowance === null || !proRate || countsEveryDay(unit)) return allowance;
  return allowanceOn(
    date < startDate ? startDate : date,
    allowance,
    { patterns, fullTimeWeek },
    unit,
  );
}

/**
 * What an Occasion gives, in its unit: its Allowance, as
 * `occasionAllowanceOf`, and its Adjustments, never pro-rated. `null` for no
 * fixed amount, whatever was added before.
 */
export function occasionEntitlementOf(
  occasion: Pick<OccasionCounted, "date" | "setting" | "adjustments">,
  by: OccasionWorker,
): number | null {
  const allowance = occasionAllowanceOf(occasion, by);
  if (allowance === null) return null;
  return occasion.adjustments.reduce(
    (total, { amount }) => total + amount,
    allowance,
  );
}

/**
 * An Occasion's Deadline by dates: what it's by, its last day, and whether
 * `today` is past it.
 */
export interface DeadlineDates {
  by: DeadlineKind;
  lastDay: string;
  passed: boolean;
}

/**
 * The Deadline of an Occasion on `date`, that date its first day, by the
 * one it fixed, as of `today`; nothing where it has none.
 */
export function deadlineOf(
  { date, setting }: Pick<OccasionCounted, "date" | "setting">,
  today: string,
): DeadlineDates | undefined {
  const { deadline } = setting.gives;
  if (deadline === null) return undefined;
  const lastDay = lastDayWithin(date, deadline);
  return { by: deadline.by, lastDay, passed: today > lastDay };
}

/**
 * An Occasion's figures, in its `unit`: what it gives and what's left of it,
 * below nothing when over, both `null` with no fixed amount; what's taken,
 * booked and awaiting a decision; and its Deadline, if any.
 */
export interface OccasionFigures {
  unit: FixedOccasionSetting["unit"];
  entitlement: number | null;
  taken: number;
  booked: number;
  awaiting: number;
  left: number | null;
  deadline: DeadlineDates | undefined;
  /** Whether no more can be taken, whatever's left (`OccasionShown`). */
  takesNoMore?: boolean;
}

/** The figures of `occasion` for the Worker `by` describes. */
export function occasionFiguresOf(
  occasion: OccasionCounted,
  by: OccasionWorkerToday,
): OccasionFigures {
  const { setting, taken, booked, awaiting } = occasion;
  const entitlement = occasionEntitlementOf(occasion, by);
  return {
    unit: setting.unit,
    entitlement,
    taken,
    booked,
    awaiting,
    left: entitlement === null ? null : entitlement - taken - booked - awaiting,
    deadline: deadlineOf(occasion, by.today),
    ...(occasion.takesNoMore && { takesNoMore: true }),
  };
}

/**
 * What's left, in words: "1 day left", or "1 day lapsed" once its Deadline
 * has passed, "2 days over", "All used", or, over aside, "No more can be
 * taken" of one that takes no more.
 */
export function occasionLeftText({
  unit,
  entitlement,
  left,
  deadline,
  takesNoMore,
}: Pick<
  OccasionFigures,
  "unit" | "entitlement" | "left" | "deadline" | "takesNoMore"
>) {
  if (takesNoMore && (left === null || left >= 0)) {
    return "No more can be taken";
  }
  if (left === null) return "No fixed amount";
  if (left === 0 && entitlement !== 0) return "All used";
  const how =
    left < 0 ? "over" : left > 0 && deadline?.passed ? "lapsed" : "left";
  return `${countedText(left, unit)} ${how}`;
}

/** What a Deadline is for, in words. */
const deadlineVerb = { start: "start it", finish: "take it" } as const;

/**
 * A Deadline while something is left, or there's no fixed amount: "Take it
 * by 11 Jan 2027", or once it's passed "Last day to take it was 11 Jan
 * 2027". Nothing otherwise, nor where no more can be taken.
 */
export function deadlineRowText({
  left,
  deadline,
  takesNoMore,
}: Pick<OccasionFigures, "left" | "deadline" | "takesNoMore">) {
  if (!deadline || takesNoMore || (left !== null && left <= 0)) {
    return undefined;
  }
  const { by, lastDay, passed } = deadline;
  const verb = deadlineVerb[by];
  const day = shortDayText(lastDay);
  return passed
    ? `Last day to ${verb} was ${day}`
    : `${verb.charAt(0).toUpperCase()}${verb.slice(1)} by ${day}`;
}

/**
 * How late `pieces` of an Occasion's Time off are for its `deadline`,
 * `counted` the days they count: to start by, any that starts after its
 * last day, however long; to finish by, every day after it. None before
 * the Occasion's date is ever late. Nothing where none is.
 */
function lateText(
  unit: FixedOccasionSetting["unit"],
  deadline: DeadlineDates | undefined,
  pieces: readonly TimeOffSpan[],
  counted: readonly CountedDay[],
) {
  if (!deadline) return [];
  const { by, lastDay } = deadline;
  const last = `${shortDayText(lastDay)}, the last day to ${deadlineVerb[by]}.`;
  if (by === "start") {
    return pieces.some(({ firstDay }) => firstDay > lastDay)
      ? [`Starts after ${last}`]
      : [];
  }
  const late = amountIn(
    unit,
    counted.filter(({ date }) => date > lastDay),
  );
  return late > 0 ? [`${countedText(late, unit)} after ${last}`] : [];
}

/** What `days` count in `unit`: in hours their minutes. */
const amountIn = (
  unit: FixedOccasionSetting["unit"],
  days: readonly CountedDay[],
) => days.map(dayInUnit(unit)).reduce((sum, { amount }) => sum + amount, 0);

/** That an Occasion's Time off makes more Blocks than usual, if it does. */
function moreBlocksText(
  { setting, standing }: Pick<OccasionCounted, "setting" | "standing">,
  calendar: WorkingCalendar,
) {
  const { mostBlocks } = setting.gives;
  if (mostBlocks === null) return [];
  const blocks = blocksOf(standing, calendar).length;
  return blocks > mostBlocks
    ? [`Taken in ${blocks} Blocks: usually up to ${mostBlocks}.`]
    : [];
}

/**
 * How far `figures` are over what's given, in words, or nothing: "1 day
 * more than the 3 days given for this."
 */
const overText = ({ unit, entitlement, left }: OccasionFigures) =>
  entitlement !== null && left !== null && left < 0
    ? [
        `${countedText(left, unit)} more than the ${signedCountedText(entitlement, unit)} given for this.`,
      ]
    : [];

/** What `occasion`'s Standing Time off is late for, or in more Blocks than usual. */
const standingWarnings = (
  occasion: OccasionCounted & Pick<OccasionShown, "counted">,
  { unit, deadline }: Pick<OccasionFigures, "unit" | "deadline">,
  calendar: WorkingCalendar,
) => [
  ...lateText(unit, deadline, occasion.standing, occasion.counted),
  ...moreBlocksText(occasion, calendar),
];

/**
 * What changing `occasion` to be on `date`, keeping `setting` where its Case
 * changes, does, said before it's saved: what it then gives, beside what it
 * gave where that differs, and its Deadline (`gives`); and which of its
 * Standing Time off would be over, late or in more Blocks than usual
 * (`warnings`), which it never refuses.
 */
export function occasionEditedOf(
  occasion: OccasionCounted & Pick<OccasionShown, "counted">,
  {
    date,
    setting = occasion.setting,
  }: { date: string; setting?: FixedOccasionSetting | undefined },
  by: OccasionReader,
): { gives: string[]; warnings: string[] } {
  const edited = { ...occasion, date, setting };
  const before = occasionFiguresOf(occasion, by);
  const after = occasionFiguresOf(edited, by);
  const given = ({ entitlement, unit }: OccasionFigures) =>
    entitlement === null
      ? "no fixed amount"
      : signedCountedText(entitlement, unit);
  const now = given(after);
  const was = given(before);
  return {
    gives: [
      now === was ? `Gives ${now}.` : `Gives ${now}, not ${was}.`,
      // Said whatever's left, as it's what the change moves.
      `${deadlineRowText({ left: null, deadline: after.deadline }) ?? "No last day to take it by"}.`,
    ],
    warnings: [
      ...overText(after),
      ...standingWarnings(edited, after, by.calendar),
    ],
  };
}

/** An Occasion in a line: "2 days taken · 1 day left". */
export const occasionLineText = (figures: OccasionFigures) =>
  `${occasionTotalsText(figures)} · ${occasionLeftText(figures)}`;

/** Time off asked for: its dates, and the days it counts. */
export interface OccasionAsked {
  span: TimeOffSpan;
  days: readonly CountedDay[];
}

/**
 * What asking for `asked` does to `occasion`, which doesn't count it yet:
 * its figures before and after, what that leaves in words (`leaves`), and
 * what's only warned of (`warnings`): going over, its own days past the
 * Deadline, and making more Blocks than usual. Never a refusal.
 */
export function occasionLeavesOf(
  occasion: OccasionCounted,
  asked: OccasionAsked,
  by: OccasionReader,
): {
  before: OccasionFigures;
  after: OccasionFigures;
  leaves: string[];
  warnings: string[];
} {
  const before = occasionFiguresOf(occasion, by);
  const withAsked = {
    ...occasion,
    awaiting: occasion.awaiting + amountIn(occasion.setting.unit, asked.days),
    standing: [...occasion.standing, asked.span],
  };
  const after = occasionFiguresOf(withAsked, by);
  const { unit, entitlement } = after;
  const beyond = [
    ...lateText(unit, after.deadline, [asked.span], asked.days),
    ...moreBlocksText(withAsked, by.calendar),
  ];
  if (entitlement === null) {
    return {
      before,
      after,
      leaves: ["No fixed amount, so nothing to go over."],
      warnings: beyond,
    };
  }
  const left = after.left!;
  const given = signedCountedText(entitlement, unit);
  if (left >= 0) {
    return {
      before,
      after,
      leaves: [`Leaves ${countedText(left, unit)} of ${given}.`],
      warnings: beyond,
    };
  }
  return {
    before,
    after,
    leaves: before.left! > 0 ? [`Uses all ${given}.`] : [],
    warnings: [...overText(after), ...beyond],
  };
}

/** What's said where another of the Type has the same date, and Case. */
export const sameDateText =
  "There’s already one with the same date. Is this another?";

/**
 * One Occasion as a card's row or a request's card lists it, with what its
 * Standing Time off is `warnings` for, late or in more Blocks than
 * usual, and each Adjustment to it in words (`adjusted`), oldest first.
 */
export interface OccasionRow extends OccasionFigures {
  occasionId: string;
  date: string;
  /** Its Case's name, where it has one. */
  caseName?: string;
  warnings: string[];
  adjusted: string[];
}

/** What `occasion` is for: its date, and its Case where it has one. */
export const whatForOf = ({
  date,
  setting: { caseName },
}: Pick<OccasionShown, "date" | "setting">) => ({
  date,
  ...(caseName !== undefined && { caseName }),
});

const rowOf = (occasion: OccasionShown, by: OccasionReader): OccasionRow => {
  const figures = occasionFiguresOf(occasion, by);
  const { unit } = figures;
  return {
    occasionId: occasion.id,
    ...whatForOf(occasion),
    ...figures,
    warnings: standingWarnings(occasion, figures, by.calendar),
    adjusted: occasion.adjustments.map((adjustment) =>
      occasionAdjustmentText(adjustment, unit),
    ),
  };
};

/** A Type's card: a row for each of its Occasions, by date, with no total. */
export interface OccasionCard {
  typeId: string;
  rows: OccasionRow[];
}

/**
 * The cards of `occasions`, given by date, the Leave year from
 * `bounds.start` to `bounds.end` shows: one for each Type, with those dated
 * in it, whatever year their Time off is in, that have any Standing.
 */
export function occasionCardsIn(
  occasions: readonly OccasionShown[],
  bounds: { start: string; end: string },
  by: OccasionReader,
): OccasionCard[] {
  const cards = new Map<string, OccasionCard>();
  for (const occasion of occasions) {
    const { typeId, date, standing } = occasion;
    if (standing.length === 0) continue;
    if (date < bounds.start || date > bounds.end) continue;
    const card = cards.get(typeId) ?? { typeId, rows: [] };
    card.rows.push(rowOf(occasion, by));
    cards.set(typeId, card);
  }
  return [...cards.values()];
}

/**
 * The Worker's others of `occasion`'s Type with Standing Time off, among
 * `occasions`: those that may be the same thing (`same`, by `mayBeSame`),
 * apart from the rest (`others`); and whether any has its date, and Case,
 * too (`again`).
 */
export function occasionsBeside(
  occasion: OccasionShown,
  occasions: readonly OccasionShown[],
  by: OccasionReader,
): { same: OccasionRow[]; others: OccasionRow[]; again: boolean } {
  const beside = occasions.filter(
    ({ id, typeId, standing }) =>
      id !== occasion.id && typeId === occasion.typeId && standing.length > 0,
  );
  const what = whatForOf(occasion);
  const isSame = (one: OccasionShown) => mayBeSame(whatForOf(one), what);
  const rows = (of: readonly OccasionShown[]) =>
    of.map((one) => rowOf(one, by));
  return {
    same: rows(beside.filter(isSame)),
    others: rows(beside.filter((one) => !isSame(one))),
    again: beside.some((one) => isSameAgain(whatForOf(one), what)),
  };
}

/**
 * One Occasion as the Entitlements Section lists it, to adjust: its figures,
 * with what its setting gives in full (`given`) and once pro-rated
 * (`allowance`), both `null` for no fixed amount, and each Adjustment.
 */
export interface OccasionEntitlement extends OccasionFigures {
  occasionId: string;
  date: string;
  /** Its Case's name, where it has one. */
  caseName?: string;
  typeId: string;
  given: number | null;
  allowance: number | null;
  adjustments: OccasionShown["adjustments"];
}

/**
 * Those of a Worker's `occasions` with Standing Time off, as the
 * Entitlements Section lists them, whatever their Types count by now.
 */
export const occasionEntitlementsOf = (
  occasions: readonly OccasionShown[],
  by: OccasionWorkerToday,
): OccasionEntitlement[] =>
  occasions
    .filter(({ standing }) => standing.length > 0)
    .map((occasion) => ({
      ...occasionFiguresOf(occasion, by),
      occasionId: occasion.id,
      ...whatForOf(occasion),
      typeId: occasion.typeId,
      given: countedAllowanceOf(occasion.setting),
      allowance: occasionAllowanceOf(occasion, by),
      adjustments: occasion.adjustments,
    }));
