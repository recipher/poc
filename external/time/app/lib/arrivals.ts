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
import { dayOf, type WorkingCalendar } from "./working-days.ts";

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

/** What an Arrival's actual date is called, by its kind. */
export const actualDateName = (kind: ArrivalKind) =>
  kind === "birth" ? "Date of birth" : "Placement date";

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
 * of the Type counts, in the setting's unit: all of it (`counted`), split
 * as a Balance is into days gone of Approved or Recorded Time off
 * (`taken`), its days still to come (`booked`) and Requested Time off's
 * (`awaiting`); and that Time off's days, earliest first (`standing`).
 */
export interface FixedType {
  typeId: string;
  setting: ArrivalSetting;
  counted: number;
  taken: number;
  booked: number;
  awaiting: number;
  standing: DaySpan[];
  /** The Adjustments made to it, oldest first. */
  adjustments: ArrivalAdjustment[];
}

/**
 * An Adjustment to one Type of one Arrival (ADR 0083): an `amount` added
 * or taken away, in the days its setting counts (calendar days for weeks,
 * Working days in halves otherwise), an `extension` of days added to or
 * taken from its Window's close, or both, with a reason the Worker reads.
 * Countered by another, never changed.
 */
export interface ArrivalAdjustment {
  id: string;
  amount: number | null;
  extension: number | null;
  reason: string;
  /** When it was made, an ISO timestamp. */
  madeAt: string;
  /** The Administrator who made it. */
  madeBy: { name: string };
}

/**
 * What `adjustments` add up to: the days added to the Allowance, and to
 * the Window's close, which never comes before the setting's.
 */
export function adjustedOf(adjustments: readonly ArrivalAdjustment[]) {
  let amount = 0;
  let extension = 0;
  for (const adjustment of adjustments) {
    amount += adjustment.amount ?? 0;
    extension += adjustment.extension ?? 0;
  }
  return { amount, extension: Math.max(0, extension) };
}

/**
 * The Allowance an Arrival of `children` has of a Type it fixed, in
 * counted days, with its Adjustments; `null` for no limit but the Window.
 */
export function fixedAllowanceOf(
  fixed: Pick<FixedType, "setting" | "adjustments">,
  children: number,
) {
  const allowance = allowanceOf(fixed.setting, children);
  return allowance === null
    ? null
    : allowance + adjustedOf(fixed.adjustments).amount;
}

/** The Window of a Type an Arrival fixed, by its date, with its Adjustments. */
export function fixedWindowOf(
  arrival: { expectedDate: string; actualDate: string | null },
  fixed: Pick<FixedType, "setting" | "adjustments">,
): WindowDates {
  return extendedWindow(
    arrivalWindowOf(arrival, fixed.setting),
    adjustedOf(fixed.adjustments).extension,
  );
}

/** `window` closing `extension` days later. */
export const extendedWindow = (
  window: WindowDates,
  extension: number,
): WindowDates => ({
  first: window.first,
  last: addDays(window.last, extension),
});

/**
 * An Adjustment to an Arrival in a sentence, for a Type counted in `unit`:
 * "Added 1 week 1 day: “8 Holidays fall inside this leave”.", "Extended
 * by 6 weeks: “Born at 30 weeks”.", or both, joined.
 */
export function arrivalAdjustmentText(
  { amount, extension, reason }: ArrivalAdjustment,
  unit: ArrivalUnit,
) {
  const parts: string[] = [];
  if (amount !== null) {
    parts.push(
      `${amount < 0 ? "took away" : "added"} ${countedText(amount, unit)}`,
    );
  }
  if (extension !== null) {
    parts.push(
      `${extension < 0 ? "shortened" : "extended"} by ${countedText(extension, "weeks")}`,
    );
  }
  const said = parts.join(" and ");
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}: “${reason}”.`;
}

/**
 * How many of a Worker's Holidays fall on Working days the `pieces` cover:
 * those leave in weeks uses up, which an Adjustment may give back. None
 * when their Holidays float, or fall on a weekend.
 */
export function holidaysInside(
  pieces: readonly DaySpan[],
  calendar: WorkingCalendar,
) {
  let count = 0;
  for (const { firstDay, lastDay } of pieces) {
    for (let day = firstDay; day <= lastDay; day = addDays(day, 1)) {
      if (dayOf(calendar, day).kind === "holiday") count += 1;
    }
  }
  return count;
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
 * What asking for `asking` leaves of an Arrival's `allowance` of the Type
 * `typeName` (in counted days, `null` for no limit) once its Standing
 * Time off of the Type has `counted`, with the last day to take it, in
 * words (`leaves`), and what it only warns of (`warnings`): going over
 * the Allowance, said as a deficit, and making more `blocks` than the
 * setting's `mostBlocks`. Never a refusal.
 */
export function arrivalLeavesOf({
  typeName,
  unit,
  allowance,
  mostBlocks,
  counted,
  asking,
  blocks,
  window,
}: {
  typeName: string;
  unit: ArrivalUnit;
  allowance: number | null;
  mostBlocks: number | null;
  counted: number;
  asking: number;
  /** The Blocks its Standing Time off of the Type makes, with it. */
  blocks: number;
  window: WindowDates;
}): { leaves: string[]; warnings: string[] } {
  const by = shortDayText(window.last);
  const leaves: string[] = [];
  const warnings: string[] = [];
  if (allowance === null) {
    leaves.push(`No limit but the Window: take it by ${by}.`);
  } else {
    const left = allowance - counted - asking;
    if (left >= 0) {
      leaves.push(
        `Leaves ${countedText(left, unit)} of ${countedText(allowance, unit)}, to take by ${by}.`,
      );
    } else {
      warnings.push(
        `That’s ${countedText(left, unit)} more than the ${countedText(allowance, unit)} for this arrival, to take by ${by}.`,
      );
    }
  }
  if (mostBlocks !== null && blocks > mostBlocks) {
    warnings.push(
      `That makes ${blocks} Blocks of ${typeName}, and the Policy expects ${
        mostBlocks === 1 ? "one" : `at most ${mostBlocks}`
      }.`,
    );
  }
  return { leaves, warnings };
}

/** The first and last days of a run of Time off, ISO, inclusive. */
export interface DaySpan {
  firstDay: string;
  lastDay: string;
}

/** Whether any day after `from` and before `to` is a Working day. */
function workingDayBetween(
  calendar: WorkingCalendar,
  from: string,
  to: string,
) {
  for (let day = addDays(from, 1); day < to; day = addDays(day, 1)) {
    if (dayOf(calendar, day).kind === "working") return true;
  }
  return false;
}

/**
 * The Blocks `pieces` make, the Standing Time off of one Type for one
 * Arrival, earliest first: each an unbroken run with no Working day
 * between its parts, joined across weekends, Holidays and Closures,
 * however many pieces it's made of.
 */
export function blocksOf(
  pieces: readonly DaySpan[],
  calendar: WorkingCalendar,
): DaySpan[] {
  const blocks: DaySpan[] = [];
  for (const { firstDay, lastDay } of [...pieces].sort((a, b) =>
    a.firstDay.localeCompare(b.firstDay),
  )) {
    const last = blocks.at(-1);
    if (last && !workingDayBetween(calendar, last.lastDay, firstDay)) {
      if (lastDay > last.lastDay) last.lastDay = lastDay;
    } else {
      blocks.push({ firstDay, lastDay });
    }
  }
  return blocks;
}

/**
 * One Type of one Arrival as its card shows it, beside the Balance
 * cards: the Allowance the Arrival fixed (in counted days, `null` for no
 * limit), what's taken, booked and awaiting a decision, what's `left`
 * (below nothing a deficit; `null` with no limit), and its Window, which
 * has `ended` once today is past its last day, when what's left is a
 * Lapse. In words, its `figure` ("24 weeks left", "1 week 2 days over",
 * "24 weeks lapsed", "No limit but the Window") and what it's `of`, its
 * Arrival and last day (`when`), the three amounts (`split`), and a
 * `warning` of Blocks past the most its setting expects.
 */
export interface ArrivalCard {
  arrivalId: string;
  /** Whether it's its Arrival's first card, which offers its date. */
  first: boolean;
  typeId: string;
  arrival: string;
  unit: ArrivalUnit;
  allowance: number | null;
  taken: number;
  booked: number;
  awaiting: number;
  left: number | null;
  window: WindowDates;
  ended: boolean;
  figure: string;
  of: string | undefined;
  when: string;
  split: string;
  warning: string | undefined;
  /** Each Adjustment made to it, in a sentence with its reason. */
  adjusted: string[];
}

/**
 * The cards of `arrivals` a Leave year from `bounds.start` to
 * `bounds.end` shows, today `today`: one for each Type with Standing Time
 * off for each Arrival, oldest Arrival first, in the order its settings
 * were fixed. A Type not asked for has none, nor one whose Time off was
 * all Declined or Cancelled. Its Allowance and Window are the setting the
 * Arrival fixed, with its Adjustments. Once its Window has ended, a card
 * shows only in the Leave years its Standing Time off touches. Blocks are joined by
 * `calendar`, the Worker's Working days.
 */
export function arrivalCardsIn(
  arrivals: readonly ArrivalShown[],
  bounds: { start: string; end: string },
  calendar: WorkingCalendar,
  today: string,
): ArrivalCard[] {
  return arrivals.flatMap((arrival) => {
    let first = true;
    return arrival.types.flatMap((fixed): ArrivalCard[] => {
      if (fixed.standing.length === 0) return [];
      const card = arrivalCardOf(arrival, fixed, calendar, today);
      const touches = fixed.standing.some(
        ({ firstDay, lastDay }) =>
          firstDay <= bounds.end && lastDay >= bounds.start,
      );
      if (card.ended && !touches) return [];
      const shown = { ...card, first };
      first = false;
      return [shown];
    });
  });
}

/**
 * One Type `fixed` of `arrival` as its card shows it on `today`, its
 * Blocks joined by `calendar`: by the setting it fixed and its
 * Adjustments.
 */
function arrivalCardOf(
  arrival: ArrivalShown,
  fixed: FixedType,
  calendar: WorkingCalendar,
  today: string,
): ArrivalCard {
  const window = fixedWindowOf(arrival, fixed);
  const ended = window.last < today;
  const { unit, mostBlocks } = fixed.setting;
  const { taken, booked, awaiting } = fixed;
  const allowance = fixedAllowanceOf(fixed, arrival.children);
  const left =
    allowance === null ? null : allowance - taken - booked - awaiting;
  const blocks = blocksOf(fixed.standing, calendar).length;
  const text = arrivalText(arrival);
  return {
    arrivalId: arrival.id,
    first: false,
    typeId: fixed.typeId,
    arrival: text,
    unit,
    allowance,
    taken,
    booked,
    awaiting,
    left,
    window,
    ended,
    figure:
      left === null
        ? "No limit but the Window"
        : `${countedText(left, unit)} ${
            left < 0 ? "over" : ended ? "lapsed" : "left"
          }`,
    of:
      allowance === null || left === null || left < 0
        ? undefined
        : `of ${countedText(allowance, unit)}`,
    when: `${text} · ${ended ? "ended" : "take it by"} ${shortDayText(window.last)}`,
    split: `${countedText(taken, unit)} taken · ${countedText(booked, unit)} booked · ${countedText(awaiting, unit)} awaiting a decision`,
    warning:
      mostBlocks !== null && blocks > mostBlocks
        ? `In ${blocks} Blocks: the Policy expects ${
            mostBlocks === 1 ? "one" : `at most ${mostBlocks}`
          }.`
        : undefined,
    adjusted: fixed.adjustments.map((adjustment) =>
      arrivalAdjustmentText(adjustment, unit),
    ),
  };
}

/**
 * One Type of one Arrival as the Entitlements tab lists it, to adjust: its
 * card's figures, with the Allowance the setting gives before any
 * Adjustment (`given`, in counted days, `null` for no limit), the last
 * day of the Window the setting gives (`policyLast`), the days the
 * Adjustments add to it (`extension`), each Adjustment, and how many of
 * the Worker's Holidays its leave in weeks covers (`holidays`).
 */
export interface ArrivalEntitlement extends ArrivalCard {
  given: number | null;
  policyLast: string;
  extension: number;
  adjustments: ArrivalAdjustment[];
  holidays: number;
}

/**
 * Each Type every one of `arrivals` still shown has fixed, oldest Arrival
 * first, ended or not, as the Entitlements tab lists them on `today`, by
 * the Worker's `calendar`.
 */
export function arrivalEntitlementsOf(
  arrivals: readonly ArrivalShown[],
  calendar: WorkingCalendar,
  today: string,
): ArrivalEntitlement[] {
  return arrivals
    .filter(({ shown }) => shown)
    .flatMap((arrival) =>
      arrival.types.map((fixed) => ({
        ...arrivalCardOf(arrival, fixed, calendar, today),
        given: allowanceOf(fixed.setting, arrival.children),
        policyLast: arrivalWindowOf(arrival, fixed.setting).last,
        extension: adjustedOf(fixed.adjustments).extension,
        adjustments: fixed.adjustments,
        holidays:
          fixed.setting.unit === "weeks"
            ? holidaysInside(fixed.standing, calendar)
            : 0,
      })),
    );
}

/**
 * Who edits an Arrival (#793, #807): its Worker, an Administrator who is
 * the Worker included, or an Approver. Asked afresh on every write.
 */
export type ArrivalRole = "worker" | "approver";

/**
 * Whether `role` may edit an Arrival: the Worker until its actual date is
 * in, an Approver at any time, and nobody while the Worker is
 * `archived`, nor anyone neither.
 */
export function mayEditArrival(
  arrival: { actualDate: string | null },
  role: ArrivalRole | undefined,
  archived: boolean,
) {
  if (archived || role === undefined) return false;
  return role === "approver" || arrival.actualDate === null;
}

/**
 * Why `role` may not make `next` of an Arrival that's `current`, today
 * being `today`: the Worker once the actual date is in (`notAllowed`),
 * so only an Approver takes it away; an actual date in the future
 * (`actualInFuture`); or that it changes nothing (`unchanged`). Nothing
 * when it may. The Worker's being Archived is the caller's to ask.
 */
export function arrivalEditProblem(
  current: ArrivalFacts,
  next: ArrivalFacts,
  role: ArrivalRole,
  today: string,
): "notAllowed" | "actualInFuture" | "unchanged" | undefined {
  if (!mayEditArrival(current, role, false)) return "notAllowed";
  if (next.actualDate !== null && next.actualDate > today) {
    return "actualInFuture";
  }
  if (
    current.kind === next.kind &&
    current.children === next.children &&
    current.expectedDate === next.expectedDate &&
    current.actualDate === next.actualDate
  ) {
    return "unchanged";
  }
  return undefined;
}

/**
 * What each Type of an Arrival with Standing Time off may be taken
 * between, by its dates as `arrival` gives them and its Adjustments'
 * extensions, in words, as an edit
 * says it before it's saved: "Maternity leave may then be taken from 13
 * Jan 2027 to 30 Mar 2028." `typeName` names a Type by its id.
 */
export function windowsText(
  arrival: ArrivalShown,
  typeName: (typeId: string) => string,
): string[] {
  return arrival.types
    .filter(({ standing }) => standing.length > 0)
    .map((fixed) => {
      const { first, last } = fixedWindowOf(arrival, fixed);
      const { typeId } = fixed;
      return `${typeName(typeId)} may then be taken from ${shortDayText(first)} to ${shortDayText(last)}.`;
    });
}

/** The days of `from` to `to` an Arrival's leave in `unit` counts. */
function daysCounted(
  unit: ArrivalUnit,
  calendar: WorkingCalendar,
  from: string,
  to: string,
) {
  let count = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (unit === "weeks" || dayOf(calendar, day).kind === "working") count++;
  }
  return count;
}

/**
 * The Standing Time off of each Type of `arrival` that falls outside
 * the Window its dates and Adjustments give it now, said in words for each Type and end:
 * it stays and keeps counting, as Time off outside employment does, so
 * it's said for someone to change. Counted in the Type's unit, Working
 * days by `calendar`, which must hold the years it falls in, Half days
 * counted whole. `named`, for the page, starts each with the Arrival.
 */
export function outsideArrivalWindowNotes(
  arrival: ArrivalShown,
  typeName: (typeId: string) => string,
  calendar: WorkingCalendar,
  { named = false }: { named?: boolean } = {},
): string[] {
  const prefix = named ? `${arrivalText(arrival)}: ` : "";
  return arrival.types.flatMap((fixed) => {
    const { typeId, setting, standing } = fixed;
    const window = fixedWindowOf(arrival, fixed);
    let early = 0;
    let late = 0;
    for (const { firstDay, lastDay } of standing) {
      const beforeEnd = addDays(window.first, -1);
      if (firstDay <= beforeEnd) {
        early += daysCounted(
          setting.unit,
          calendar,
          firstDay,
          lastDay < beforeEnd ? lastDay : beforeEnd,
        );
      }
      const afterStart = addDays(window.last, 1);
      if (lastDay >= afterStart) {
        late += daysCounted(
          setting.unit,
          calendar,
          firstDay > afterStart ? firstDay : afterStart,
          lastDay,
        );
      }
    }
    const said = (count: number, where: string) => {
      const one = count === 1;
      return `${prefix}${countedText(count, setting.unit)} of ${typeName(typeId)} ${one ? "is" : "are"} ${where}. ${
        one ? "It stays and keeps" : "They stay and keep"
      } counting unless someone changes ${one ? "its" : "their"} dates.`;
    };
    return [
      ...(early > 0
        ? [
            said(
              early,
              `before ${shortDayText(window.first)}, when it may start`,
            ),
          ]
        : []),
      ...(late > 0
        ? [said(late, `after ${shortDayText(window.last)}, when it must end`)]
        : []),
    ];
  });
}
