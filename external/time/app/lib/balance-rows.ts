/**
 * A Balance's card in rows (ADR 0073, ADR 0085): what's earned so far, each
 * pot of carried days and This year's, and the Time off beyond what's
 * earned. Pure and client-safe; today is always an argument.
 */
import type { Share } from "./accrual.ts";
import { potAmountText } from "./balance-text.ts";
import {
  type Balance,
  earnedBy,
  moreThanEarned,
  type StandingDay,
} from "./balances.ts";
import {
  type CarriedUse,
  isKeptForGood,
  ownDaysLastTo,
  partLabelOf,
} from "./carry-overs.ts";
import {
  dayBesideText,
  dayMonthText,
  dayNumber,
  fullDayText,
  shortDayText,
  endless,
} from "./days.ts";
import {
  amountText,
  daysText,
  type LeaveYearUnit,
  figureText,
  hoursText,
  shownIn,
} from "./policies.ts";
import { countsAsItsType } from "./time-off.ts";
import { byUnit } from "./unit-facts.ts";

/**
 * A row of carried days: an ordinary Carry-over's or a part's, of days
 * carried passing through ("Carried from 2027") or of Protected days
 * ("Protected by Sickness, from the year to 14 Jul 2027"), the days carried,
 * what's left of them, its date.
 */
export interface CarriedRow {
  label: string;
  days: number;
  left: number;
  /** "use by 31 Mar", "all in use", "never expire", "3 days lapsed on 31 Mar"… */
  date: string;
  /** Whether the date is a warning: some are unused before it. */
  warn: boolean;
}

/** A Balance's card in rows (ADR 0073), carried days used first. */
export interface BalanceRows {
  /**
   * Fraction across the bar and the line beneath it, only on Accrual or in a
   * Waiting period, and not in a Leave year that gives nothing (`noneYet`).
   */
  accrual?: { tick: number; line: string };
  /**
   * An amber line for each piece of Standing Time off beyond what will
   * have been earned by its last day, only on Accrual and where there's
   * one, saying whether it's awaiting a decision.
   */
  beyondEarned?: { line: string; awaiting: boolean }[];
  /**
   * A row for each Carry-over of days into the year, and a
   * row for each part of their Protected days that lapses by the year's
   * end: all used before This year's.
   */
  carried: CarriedRow[];
  /**
   * A row for each part of their Protected days that outlasts the year,
   * used after This year's (ADR 0085).
   */
  outlasting: CarriedRow[];
  /**
   * This year's own: the days of the Entitlement that aren't carried,
   * less a deficit carried, and what's left of them; with the deficit,
   * how it reads ("25 less 2 days over last year").
   */
  thisYears: { days: number; left: number; deficit?: string };
}

/**
 * The earned figure and next share behind the Balance card. In a Waiting
 * period that credits anything once it's over, the next is all of that,
 * on the first day after it (`allYoursOn`).
 */
export function accrualOf(
  balance: Balance,
  today: string,
): { earned: number; next: Share | null; allYoursOn?: string } | undefined {
  const { shares, leavingDate, waitingPeriod } = balance.entitlement;
  if (!shares || today > (leavingDate ?? balance.bounds.end)) return undefined;
  const earned = earnedBy(balance, today);
  if (waitingPeriod && today < waitingPeriod.yoursFrom) {
    const on = waitingPeriod.yoursFrom;
    const credited = earnedBy(balance, on);
    if (credited > 0) {
      return {
        earned,
        next: { on, amount: credited },
        allYoursOn: on,
      };
    }
  }
  return {
    earned,
    // A month wholly paused earns nothing, so isn't the next share.
    next: shares.find(({ on, amount }) => on > today && amount > 0) ?? null,
  };
}

function accrualRowOf(
  balance: Balance,
  today: string,
  carried: number,
  used: number,
) {
  const accrual = accrualOf(balance, today);
  // "None yet" says it where the Leave year gives nothing.
  if (!accrual || balance.noneYet) return undefined;
  const { earned, next, allYoursOn } = accrual;
  const { days } = balance.entitlement;
  // Carried days have their own bars. This year's bar stretches to fit
  // all the Time off it covers when the Worker is over.
  const whole = Math.max(days - carried, used);
  const shown = shownIn(balance.unit);
  const figure = (amount: number) => figureText(shown(amount), balance.unit);
  const moreOn = ({ on, amount }: Share) =>
    `${figure(amount)} more on ${dayMonthText(on)}${
      on === balance.entitlement.leavingDate ? ", your Leaving date" : ""
    }`;
  let more = next ? ` · ${moreOn(next)}` : "";
  if (allYoursOn && next) {
    // "All" only when what's credited is the whole Entitlement; short of
    // it, the share after follows.
    const all = shown(next.amount) >= shown(days);
    const after = all
      ? undefined
      : balance.entitlement.shares?.find(
          ({ on, amount }) => on > allYoursOn && amount > 0,
        );
    more = ` · ${all ? "All " : ""}${figure(next.amount)} is yours on ${shortDayText(allYoursOn)}, once the Waiting period is over${
      after ? `, then ${moreOn(after)}` : ""
    }`;
  }
  return {
    tick: whole > 0 ? Math.max(0, earned - carried) / whole : 0,
    line: `Earned so far ${figure(earned)} of ${figure(days)}${more}`,
  };
}

/** A piece of Standing Time off, as a Balance card lists it. */
export interface StandingPiece {
  typeId: string;
  state: StandingDay["state"];
  firstDay: string;
  /** Its last day, or `null` while it has no end date. */
  lastDay: string | null;
  arrivalId?: string | null;
  occasionId?: string | null;
}

/**
 * Each of `timeOff` of `balance`'s Type whose Standing Time off up to its
 * last day in the Leave year is more than will have been earned by then,
 * with how much more (`more`), in date order: none without Accrual, nor
 * for an Arrival's or an Occasion's, which the Balance doesn't count. An
 * open piece's last day is `today`.
 */
export function beyondEarnedOf<T extends StandingPiece>(
  balance: Balance,
  timeOff: readonly T[],
  today: string,
) {
  const { standing } = balance;
  if (!standing) return [];
  const { start, end } = balance.bounds;
  return timeOff
    .filter(
      (piece) => piece.typeId === balance.type.id && countsAsItsType(piece),
    )
    .flatMap((piece) => {
      const last = piece.lastDay ?? today;
      if (last < start || piece.firstDay > end) return [];
      const more = moreThanEarned(balance, standing, last > end ? end : last);
      return more > 0 ? [{ ...piece, lastDay: last, more }] : [];
    })
    .sort((a, b) => (a.firstDay < b.firstDay ? -1 : 1));
}

/** How a Balance card says a piece of Standing Time off stands. */
const pieceStateText = (
  { state, lastDay }: { state: StandingDay["state"]; lastDay: string },
  today: string,
) =>
  state === "requested"
    ? "awaiting a decision"
    : lastDay < today
      ? "taken"
      : "booked";

/**
 * `balance` as its card's rows on `today`: each Carry-over of days into
 * the year as its own pot, used first, and This year's. A card with
 * neither a Carried over row nor a deficit is the single row it was.
 * Under Accrual, a line for each of the Worker's Standing `timeOff` beyond
 * what will have been earned by its last day.
 */
export function balanceRowsOf(
  balance: Balance,
  today: string,
  timeOff: readonly StandingPiece[] = [],
): BalanceRows {
  const { entitlement, taken, booked, awaiting, bounds, cutFrom } = balance;
  const ownLastTo = ownDaysLastTo(bounds, cutFrom);
  const { carryOvers = [], uses = [], partUses = [] } = entitlement;
  const carried: { row: CarriedRow; order: string; from: string }[] = [];
  const outlasting: typeof carried = [];
  let counted = 0;
  let used = 0;
  let deficit = 0;
  carryOvers.forEach((carryOver, index) => {
    const use = uses[index];
    if (carryOver.days < 0) deficit -= carryOver.days;
    if (carryOver.days > 0 && use) {
      counted += carryOver.days - use.lapse;
      used += use.used;
      // Ordinary carried days are used before the year's own, unless they
      // outlast it (ADR 0088), when they're used after it, their date in
      // a later year.
      const outlastsYear =
        use.expiryDate !== null && use.expiryDate > bounds.end;
      const usedAfter = use.expiryDate !== null && use.expiryDate > ownLastTo;
      (usedAfter ? outlasting : carried).push({
        order: use.expiryDate ?? bounds.end,
        from: carryOver.yearFirstDay,
        row: {
          label: partLabelOf(carryOver),
          days: carryOver.days,
          left: use.expired ? 0 : use.unused,
          ...carriedDateOf(
            use,
            today,
            (day) =>
              outlastsYear ? fullDayText(day) : dayBesideText(day, bounds),
            balance.unit,
          ),
        },
      });
    }
    (carryOver.parts ?? []).forEach((part, partIndex) => {
      const partUse = partUses[index]?.[partIndex];
      if (part.days <= 0 || !partUse) return;
      counted += part.days - partUse.lapse;
      used += partUse.used;
      const from = part.carriedFrom ?? carryOver.yearFirstDay;
      const row = {
        label: partLabelOf(carryOver, part),
        days: part.days,
        left: partUse.expired ? 0 : partUse.unused,
        ...carriedDateOf(partUse, today, fullDayText, balance.unit),
      };
      // A second Tier's kept for good go as the first's do.
      const usedFirst =
        part.useBy === null ? isKeptForGood(part) : part.useBy <= ownLastTo;
      (usedFirst ? carried : outlasting).push({
        order: part.useBy ?? endless,
        from,
        row,
      });
    });
  });
  const inOrder = (rows: typeof carried) =>
    rows
      .map((entry, index) => ({ ...entry, index }))
      .sort((a, b) =>
        a.order < b.order
          ? -1
          : a.order > b.order
            ? 1
            : a.from < b.from
              ? -1
              : a.from > b.from
                ? 1
                : a.index - b.index,
      )
      .map(({ row }) => row);
  const days = entitlement.days - counted;
  const usedThisYear = taken + booked + awaiting - used;
  const accrual = accrualRowOf(balance, today, counted, usedThisYear);
  const beyondEarned = beyondEarnedOf(balance, timeOff, today).map((piece) => ({
    line: `${dayMonthText(piece.firstDay)} – ${dayMonthText(piece.lastDay)} (${pieceStateText(piece, today)}): ${potAmountText(piece.more, balance.unit)} more than will have been earned by ${dayMonthText(piece.lastDay)}`,
    awaiting: piece.state === "requested",
  }));
  return {
    ...(accrual && { accrual }),
    ...(beyondEarned.length > 0 && { beyondEarned }),
    carried: inOrder(carried),
    outlasting: inOrder(outlasting),
    thisYears: {
      days,
      left: days - usedThisYear,
      ...(deficit > 0
        ? {
            deficit: `${byUnit(balance.unit, { days: () => String(days + deficit), hours: () => hoursText(days + deficit), calendarDays: () => String(days + deficit) })} less ${amountText(deficit, balance.unit)} over last year`,
          }
        : {}),
    },
  };
}

/** A Carried over row's date, and whether it warns. */
function carriedDateOf(
  { expiryDate, unused, expired }: CarriedUse,
  today: string,
  dateText: (iso: string) => string,
  unit: LeaveYearUnit,
): Pick<CarriedRow, "date" | "warn"> {
  if (expiryDate === null) return { date: "never expire", warn: false };
  const day = dateText(expiryDate);
  if (expired) {
    return {
      date:
        unused > 0
          ? `${amountText(unused, unit)} lapsed on ${day}`
          : `all used by ${day}`,
      warn: false,
    };
  }
  if (unused === 0) return { date: "all in use", warn: false };
  const toGo = dayNumber(expiryDate) - dayNumber(today) + 1;
  return {
    date:
      toGo <= 14 ? `use by ${day}, ${daysText(toGo)} to go` : `use by ${day}`,
    warn: true,
  };
}
