/**
 * Time off counted per Rolling period (ADR 0103): one module that works out
 * every figure of it when read, from the Type's Standing days, the dated
 * Adjustments and today's Policy, so the card, the form, a request's card and the Tools can't
 * disagree; and the setting in words. Nothing is stored. Pure and
 * client-safe.
 */
import { formatDate } from "@poc/ui/lib/date";

import type { StandingDay } from "./balances.ts";
import {
  comparesWith,
  countsAlike,
  type DayCount,
  dayCountField,
  dayCountOf,
  dayCountText,
} from "./day-counts.ts";
import { addDays, addMonths, dayNumber } from "./days.ts";
import { type EffectivePolicy, proRateByOf } from "./effective-policy.ts";
import { amountText, type Family, type LeaveYearUnit } from "./policies.ts";
import {
  type RollingAdjustment,
  rollingAdjustmentsIn,
  rollingAdjustmentText,
} from "./rolling-adjustments.ts";
import {
  rollingLengthText,
  type RollingRuns,
  rollingRunsTexts,
  type RollingSetting,
} from "./rolling-setting.ts";
import {
  allowanceOn,
  oneDayProRateExample,
  type ProRateBy,
  proRatingLessThan,
} from "./pro-rating.ts";
import { countsEveryDay } from "./unit-facts.ts";
import { countedText, dayInUnit, isOne } from "./units.ts";

/** A Rolling period by dates: its first and last days, inclusive, ISO. */
export interface RollingPeriod {
  start: string;
  end: string;
}

/**
 * The period of `length` running back from `end`, its last day: 12 months
 * ending on 14 June 2027 start on 15 June 2026. A month without the date
 * uses its last day.
 */
export const backwardPeriodOf = (
  end: string,
  { count, unit }: RollingSetting["length"],
): RollingPeriod => ({
  start: addDays(
    unit === "weeks" ? addDays(end, -7 * count) : addMonths(end, -count),
    1,
  ),
  end,
});

/**
 * The period of `length` a first day taken on `start` opens: 12 months from
 * 1 June end on 31 May. A month without the date uses its last day, before
 * the day comes off, as an Arrival's Window does.
 */
export const forwardPeriodOf = (
  start: string,
  { count, unit }: RollingSetting["length"],
): RollingPeriod => ({
  start,
  end: addDays(
    unit === "weeks" ? addDays(start, 7 * count) : addMonths(start, count),
    -1,
  ),
});

/** A counted day, everything taken on it together, in the Type's unit. */
export interface RollingDay {
  date: string;
  amount: number;
  /** What its own period gives. */
  entitlement: number;
  /** How much of `amount` is beyond what its period gives, or 0. */
  over: number;
}

/**
 * What could be taken on a day, as `rollingLeaveOf` reads it: what the
 * period that leaves the least gives, what it uses, and what that leaves,
 * below nothing when over. `entitlement` less the three is always `left`.
 */
export interface RollingBalance {
  entitlement: number;
  /** Gone by today, of Approved or Recorded Time off. */
  taken: number;
  /** Still to come of them. */
  booked: number;
  /** Requested, gone or not. */
  awaiting: number;
  left: number;
}

/** A forward period that leave opens, and its own Balance. */
export interface OpenedPeriod extends RollingPeriod, RollingBalance {}

/** A day the Balance is other than it was the day before. */
export interface RollingChange {
  on: string;
  /** What's left from that day. */
  left: number;
  /** How much more, or less, that is than the day before. */
  by: number;
  /**
   * Whether leave drops out or comes into reach, or a forward period opens
   * or ends; the Working pattern changes; or neither, and only Adjustments
   * start or stop counting.
   */
  because: "leave" | "pattern" | "adjustment";
  /** What the Adjustments that start counting that day come to, unless 0. */
  starts?: number;
  /** What those that stop counting come to, unless 0. */
  stops?: number;
}

/** An Adjustment as periods count it: its date, and its amount in the Type's unit. */
export interface DatedAmount {
  date: string;
  amount: number;
}

/** Everything a Rolling period's Type comes to for a Worker. */
export interface RollingLeave {
  /** What every figure is in. */
  unit: LeaveYearUnit;
  /** Each day it counts, in date order, and how much of it is over. */
  days: RollingDay[];
  /** Forward, each period its leave opens, in date order; none backward. */
  periods: OpenedPeriod[];
  /**
   * What could be taken on `day`. Backward, without it, or any leave after
   * it, going over: the least, over it and every later counted day whose
   * period holds it, of that day's Entitlement less what its period uses.
   * Forward, what the period holding it leaves, or all of a new one where
   * none is open.
   */
  balanceOn(day: string): RollingBalance;
  /**
   * What the period of `day` itself gives, whatever later leave holds back
   * of it: backward, the one ending on it; forward, the one holding it, or
   * one that opened on it. Its `allowance`, once pro-rated, and with the
   * Adjustments that count on it (`adjustmentCounts`) its `entitlement`.
   */
  givenOn(day: string): { allowance: number; entitlement: number };
  /**
   * The days an Adjustment dated `dated` counts for: backward, each whose
   * period holds the date; forward, those of the period that holds it, or
   * else of the next to open, or none where no leave has opened one yet.
   */
  adjustmentPeriod(dated: string): RollingPeriod | undefined;
  /** Whether an Adjustment dated `dated` counts in what `day` could take. */
  adjustmentCounts(dated: string, day: string): boolean;
  /** Every day after `day` the Balance changes, in date order. */
  changesAfter(day: string): RollingChange[];
}

/** What reading a setting one way or the other gives, `changesAfter` aside. */
interface Read extends Pick<
  RollingLeave,
  | "days"
  | "periods"
  | "balanceOn"
  | "givenOn"
  | "adjustmentPeriod"
  | "adjustmentCounts"
> {
  /** The only days the Balance can change, leave alone considered. */
  changeDays: string[];
  /** The only days an Adjustment dated `dated` can start or stop counting. */
  adjustmentDays(dated: string): string[];
  /** Whether a change on `day` is by a new Working pattern. */
  byPattern(day: string): boolean;
}

/** What each way of running reads a Type's leave from. */
interface Reading {
  length: RollingSetting["length"];
  /** What's counted each day, all of it together, in date order. */
  amounts: ReadonlyMap<string, number>;
  /** What the pattern in force on a day gives. */
  allowanceOn(day: string): number;
  /** What the Adjustments whose dates `counts` accepts come to. */
  adjustedBy(counts: (dated: string) => boolean): number;
  /** What `period` leaves of `entitlement`, and what it uses. */
  balanceIn(period: RollingPeriod, entitlement: number): RollingBalance;
}

/** Backward: each day is judged over the period ending on it. */
function readBackward({
  length,
  amounts,
  allowanceOn,
  adjustedBy,
  balanceIn,
}: Reading): Read {
  const adjustmentCounts = (dated: string, day: string) =>
    dated <= day && backwardPeriodOf(day, length).start <= dated;
  const entitlementOn = (day: string) =>
    allowanceOn(day) + adjustedBy((dated) => adjustmentCounts(dated, day));
  const periodEnding = (end: string) =>
    balanceIn(backwardPeriodOf(end, length), entitlementOn(end));
  /** Each counted day's own period, and what it leaves. */
  const judged = [...amounts].map(([date, amount]) => ({
    date,
    amount,
    start: backwardPeriodOf(date, length).start,
    balance: periodEnding(date),
  }));
  /** The first day whose period no longer holds `date`. */
  const dropsOutOn = (date: string) => {
    let day =
      length.unit === "weeks"
        ? addDays(date, 7 * length.count)
        : addMonths(date, length.count);
    // A shorter month's last day ends the period of the days it lacks.
    while (backwardPeriodOf(day, length).start <= date) day = addDays(day, 1);
    return day;
  };
  return {
    days: judged.map(({ date, amount, balance }) => ({
      date,
      amount,
      entitlement: balance.entitlement,
      over: Math.min(amount, Math.max(0, -balance.left)),
    })),
    periods: [],
    balanceOn: (day) =>
      judged
        .filter(({ date, start }) => date > day && start <= day)
        .reduce(
          (least, { balance }) => (balance.left < least.left ? balance : least),
          periodEnding(day),
        ),
    givenOn: (day) => ({
      allowance: allowanceOn(day),
      entitlement: entitlementOn(day),
    }),
    // Leave comes into reach, is taken, is behind or drops out.
    changeDays: judged.flatMap(({ date, start }) => [
      start,
      date,
      addDays(date, 1),
      dropsOutOn(date),
    ]),
    byPattern: (day) => allowanceOn(day) !== allowanceOn(addDays(day, -1)),
    adjustmentCounts,
    adjustmentPeriod: (dated) => ({
      start: dated,
      end: addDays(dropsOutOn(dated), -1),
    }),
    adjustmentDays: (dated) => [dated, dropsOutOn(dated)],
  };
}

/**
 * Forward: a period opens on the first counted day, and the next on the
 * first after it ends, each giving what the pattern on its opening day does.
 */
function readForward({
  length,
  amounts,
  allowanceOn,
  adjustedBy,
  balanceIn,
}: Reading): Read {
  const opened: RollingPeriod[] = [];
  for (const date of amounts.keys()) {
    const last = opened.at(-1);
    if (!last || date > last.end) opened.push(forwardPeriodOf(date, length));
  }
  // The first to end on or after a date holds it, or is the next to open.
  const adjustmentPeriod = (dated: string) =>
    opened.find(({ end }) => dated <= end);
  const periods = opened.map((dates): OpenedPeriod => {
    const adjusted = adjustedBy((dated) => adjustmentPeriod(dated) === dates);
    return {
      ...dates,
      ...balanceIn(dates, allowanceOn(dates.start) + adjusted),
    };
  });
  const holding = (day: string) => periodHolding(periods, day);
  const adjustmentCounts = (dated: string, day: string) => {
    const its = adjustmentPeriod(dated);
    const open = holding(day);
    if (open) return its?.start === open.start;
    // With none open, one opening that day would be the next.
    return (
      (!its || its.start > day) && dated <= forwardPeriodOf(day, length).end
    );
  };
  const givenOn = (day: string) => {
    const allowance = allowanceOn(holding(day)?.start ?? day);
    return {
      allowance,
      entitlement:
        allowance + adjustedBy((dated) => adjustmentCounts(dated, day)),
    };
  };
  /** The first day a period could open and still reach `dated`. */
  const reachedFrom = (dated: string) => {
    let day = backwardPeriodOf(dated, length).start;
    while (forwardPeriodOf(day, length).end < dated) day = addDays(day, 1);
    while (forwardPeriodOf(addDays(day, -1), length).end >= dated) {
      day = addDays(day, -1);
    }
    return day;
  };
  const days: RollingDay[] = [];
  let used = 0;
  let current: OpenedPeriod | undefined;
  for (const [date, amount] of amounts) {
    const period = holding(date)!;
    if (period !== current) used = 0;
    current = period;
    used += amount;
    const { entitlement } = period;
    days.push({
      date,
      amount,
      entitlement,
      over: Math.min(amount, Math.max(0, used - entitlement)),
    });
  }
  return {
    days,
    periods,
    balanceOn(day) {
      const open = holding(day);
      if (!open) {
        return balanceIn({ start: day, end: day }, givenOn(day).entitlement);
      }
      const { entitlement, taken, booked, awaiting, left } = open;
      return { entitlement, taken, booked, awaiting, left };
    },
    givenOn,
    changeDays: periods.flatMap(({ start, end }) => [start, addDays(end, 1)]),
    // One open keeps the amount it opened with.
    byPattern(day) {
      const before = addDays(day, -1);
      return (
        !holding(day) &&
        !holding(before) &&
        allowanceOn(day) !== allowanceOn(before)
      );
    },
    adjustmentCounts,
    adjustmentPeriod,
    adjustmentDays: (dated) => [reachedFrom(dated)],
  };
}

/** The one of `periods` that holds `day`, if any does. */
export const periodHolding = <Period extends RollingPeriod>(
  periods: readonly Period[],
  day: string,
) => periods.find(({ start, end }) => start <= day && day <= end);

/** What `amounts` come to together. */
const sumOf = (amounts: readonly Pick<DatedAmount, "amount">[]) =>
  amounts.reduce((sum, { amount }) => sum + amount, 0);

/** How each way a Rolling period may run is read. */
const readers = {
  forward: readForward,
  backward: readBackward,
} satisfies Record<RollingRuns, (reading: Reading) => Read>;

/**
 * What the Type with resolved `setting` comes to for a Worker, from `days`,
 * all its Standing days with neither an Occasion nor an Arrival, Requested
 * included, whatever Leave year they're in, and their Working patterns and
 * Full-time week (`proRateByOf`), with its `adjustments`, never pro-rated
 * and never opening a period: backward, each day's own pattern
 * pro-rates its amount, and forward, the one on the day its period opens.
 * A day over counts as used, like any other, and over is judged in date
 * order. To see what leave asked for would do, add its days and read both.
 */
export function rollingLeaveOf({
  setting,
  days,
  adjustments,
  today,
  ...proRateBy
}: {
  setting: RollingSetting;
  adjustments: readonly DatedAmount[];
  days: readonly Pick<StandingDay, "state" | "date" | "amount" | "minutes">[];
  today: string;
} & ProRateBy): RollingLeave {
  const { unit = "days", allowance, length, runs, proRate } = setting;
  const counted = days
    .map(dayInUnit(unit))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const amounts = new Map<string, number>();
  for (const { date, amount } of counted) {
    amounts.set(date, (amounts.get(date) ?? 0) + amount);
  }
  const read = readers[runs]({
    length,
    amounts,
    allowanceOn: (day) =>
      proRate ? allowanceOn(day, allowance, proRateBy, unit) : allowance,
    adjustedBy: (counts) => sumOf(adjustments.filter((a) => counts(a.date))),
    balanceIn({ start, end }, entitlement) {
      const used = { taken: 0, booked: 0, awaiting: 0 };
      for (const { date, state, amount } of counted) {
        if (date < start) continue;
        if (date > end) break;
        if (state === "requested") used.awaiting += amount;
        else if (date < today) used.taken += amount;
        else used.booked += amount;
      }
      return {
        entitlement,
        ...used,
        left: entitlement - used.taken - used.booked - used.awaiting,
      };
    },
  });
  const { balanceOn, givenOn, adjustmentCounts, adjustmentPeriod } = read;
  const leaveDays = new Set(read.changeDays);

  return {
    unit,
    days: read.days,
    periods: read.periods,
    balanceOn,
    givenOn,
    adjustmentCounts,
    adjustmentPeriod,
    changesAfter(day) {
      const candidates = new Set([
        ...leaveDays,
        ...adjustments.flatMap(({ date }) => read.adjustmentDays(date)),
        ...(proRate ? proRateBy.patterns.map(({ from }) => from) : []),
      ]);
      const changes: RollingChange[] = [];
      let was = balanceOn(day).left;
      for (const on of [...candidates].sort()) {
        if (on <= day) continue;
        const { left } = balanceOn(on);
        if (left === was) continue;
        const before = addDays(on, -1);
        const starts = sumOf(
          adjustments.filter(
            ({ date }) =>
              adjustmentCounts(date, on) && !adjustmentCounts(date, before),
          ),
        );
        const stops = sumOf(
          adjustments.filter(
            ({ date }) =>
              adjustmentCounts(date, before) && !adjustmentCounts(date, on),
          ),
        );
        changes.push({
          on,
          left,
          by: left - was,
          because: read.byPattern(on)
            ? "pattern"
            : leaveDays.has(on)
              ? "leave"
              : "adjustment",
          ...(starts !== 0 && { starts }),
          ...(stops !== 0 && { stops }),
        });
        was = left;
      }
      return changes;
    },
  };
}

/** The Working patterns a Worker's days are judged by, as a calendar has them. */
type PatternsHeld = Parameters<typeof proRateByOf>[1];

/**
 * What each Type `policy` offers counted per Rolling period is worked out
 * from, in its order: its setting; the Worker's days of it among `days`,
 * their Standing days with neither an Occasion nor an Arrival
 * (`standingDays`); the Adjustments to it among `adjustments`, those to
 * their Rolling periods, in its unit; and what pro-rates it, by their
 * `calendar`.
 */
export const rollingReadOf = (
  policy: Pick<EffectivePolicy, "types" | "fullTimeWeek" | "standardDay">,
  {
    days,
    adjustments,
    calendar,
  }: {
    days: readonly StandingDay[];
    adjustments: readonly RollingAdjustment[];
    calendar: PatternsHeld;
  },
) =>
  policy.types.flatMap(({ type, settings: { counting } }) =>
    counting.per === "rolling"
      ? [
          {
            type,
            setting: counting,
            days: days.filter(({ typeId }) => typeId === type.id),
            adjustments: rollingAdjustmentsIn(
              adjustments,
              type.id,
              { unit: counting.unit ?? "days", dayCount: dayCountOf(counting) },
              { policy, ...calendar },
            ),
            proRateBy: proRateByOf(policy, calendar),
          },
        ]
      : [],
  );

/**
 * What each Type `policy` offers counted per Rolling period comes to for
 * its Worker, from what `rollingReadOf` reads, their Standing days in every
 * Leave year.
 */
export const rollingTypesOf = (
  policy: Parameters<typeof rollingReadOf>[0],
  { today, ...read }: Parameters<typeof rollingReadOf>[1] & { today: string },
) =>
  rollingReadOf(policy, read).map(
    ({ type, setting, days, adjustments, proRateBy }) => ({
      type,
      setting,
      adjustments,
      leave: rollingLeaveOf({
        setting,
        days,
        adjustments,
        today,
        ...proRateBy,
      }),
    }),
  );

/** Whether `policy` counts any Type per Rolling period, so its days are read. */
export const countsRolling = ({ types }: Pick<EffectivePolicy, "types">) =>
  types.some(({ settings }) => settings.counting.per === "rolling");

/**
 * A Rolling period's Type as its card shows it, read for today: its
 * Balance, and every date that changes; forward, the period open today, if
 * one is, and any that booked leave opens later; and each Adjustment that counts today or may yet, with its reason (`adjusted`).
 */
export type RollingCard = RollingBalance & {
  typeId: string;
  typeName: string;
  family: Family;
  length: RollingSetting["length"];
  unit: LeaveYearUnit;
  /** Which days it counts, in calendar days: every day where missing. */
  dayCount?: DayCount;
  adjusted: string[];
  changes: RollingChange[];
} & (
    | { runs: "backward" }
    | {
        runs: "forward";
        period: RollingPeriod | undefined;
        later: OpenedPeriod[];
      }
  );

/** The card of each of `types` (`rollingTypesOf`), read for `today`. */
export const rollingCardsOf = (
  types: ReturnType<typeof rollingTypesOf>,
  today: string,
): RollingCard[] =>
  types.map(({ type, setting, adjustments, leave }) => ({
    typeId: type.id,
    typeName: type.name,
    family: type.family,
    length: setting.length,
    unit: leave.unit,
    ...dayCountField(
      dayCountOf({ unit: leave.unit, dayCount: setting.dayCount }),
    ),
    ...leave.balanceOn(today),
    adjusted: adjustments
      .filter(({ date }) => {
        const counts = leave.adjustmentPeriod(date);
        return !counts || counts.end >= today;
      })
      .map(rollingAdjustmentText),
    changes: leave.changesAfter(today),
    ...(setting.runs === "forward"
      ? {
          runs: "forward",
          period: periodHolding(leave.periods, today),
          later: leave.periods.filter(({ start }) => start > today),
        }
      : { runs: "backward" }),
  }));

/** "1 day added stops counting", "2 days taken away start counting". */
const adjustmentPhrase = (amount: number, does: string, unit: LeaveYearUnit) =>
  `${countedText(amount, unit)} ${amount < 0 ? "taken away" : "added"} ${does}${isOne(Math.abs(amount), unit) ? "s" : ""} counting`;

/**
 * Why a Balance changes, as its card says it: "1 day back", "4h fewer", "1
 * day added stops counting", or more than one of them.
 */
export function rollingChangeText(
  {
    by,
    because,
    starts = 0,
    stops = 0,
  }: Pick<RollingChange, "by" | "because" | "starts" | "stops">,
  unit: LeaveYearUnit,
) {
  const rest = because === "adjustment" ? 0 : by - starts + stops;
  const amount = countedText(rest, unit);
  return [
    ...(rest === 0
      ? []
      : because === "pattern"
        ? [`${amount} ${rest < 0 ? "fewer" : "more"}, by a new Working pattern`]
        : [`${amount} ${rest < 0 ? "fewer" : "back"}`]),
    ...(starts === 0 ? [] : [adjustmentPhrase(starts, "start", unit)]),
    ...(stops === 0 ? [] : [adjustmentPhrase(stops, "stop", unit)]),
  ].join(", ");
}

/** What's left, or how far over, in `unit`: "2 days left", "1 day over". */
export const rollingLeftText = (left: number, unit: LeaveYearUnit) =>
  `${countedText(left, unit)} ${left < 0 ? "over" : "left"}`;

/** One period of `length` after "the" or "a new": "12 months", "week". */
export const onePeriodText = (length: RollingSetting["length"]) =>
  length.count === 1
    ? length.unit === "weeks"
      ? "week"
      : "month"
    : rollingLengthText(length);

/** Forward, with none open: "12 months start with the first day taken". */
export const noneOpenText = (length: RollingSetting["length"]) =>
  `${length.count === 1 ? `A ${onePeriodText(length)} starts` : `${rollingLengthText(length)} start`} with the first day taken`;

/** A period's dates: "8 Jun 2026 – 7 Jun 2027". */
export const periodDatesText = ({ start, end }: RollingPeriod) =>
  `${formatDate(start)} – ${formatDate(end)}`;

/** The day the dialog's example is worked out from. */
const exampleDate = "2027-03-10";

/**
 * A Rolling period as an example in dates, as the Type dialog says it: "A
 * day taken on 10 Mar 2027 is counted with everything taken since 11 Mar
 * 2026."
 */
export const rollingExampleText = ({
  length,
  runs,
}: Pick<RollingSetting, "length" | "runs">) =>
  runs === "forward"
    ? `First taken on ${formatDate(exampleDate)}: that period runs to ${formatDate(forwardPeriodOf(exampleDate, length).end)}. The next starts with the first day taken after that.`
    : `A day taken on ${formatDate(exampleDate)} is counted with everything taken since ${formatDate(backwardPeriodOf(exampleDate, length).start)}.`;

/** What pro-rating a Rolling period's Allowance gives, as `oneDayProRateExample`. */
export const rollingProRateExample = ({
  runs,
  ...setting
}: Omit<Parameters<typeof oneDayProRateExample>[0], "on"> &
  Pick<RollingSetting, "runs">) =>
  oneDayProRateExample({
    on:
      runs === "forward" ? "on the day the period starts" : "on each day taken",
    ...setting,
  });

/** `own`'s amount against `above`'s, each in its unit. */
const amountPhrase = (
  own: Pick<RollingSetting, "allowance" | "unit">,
  above: Pick<RollingSetting, "allowance" | "unit">,
) =>
  `${amountText(own.allowance, own.unit ?? "days")}, not ${amountText(above.allowance, above.unit ?? "days")}`;

/** What `setting` counts in, its unit resolved. */
const countedIn = ({
  unit = "days",
  dayCount,
}: Pick<RollingSetting, "unit" | "dayCount">) => ({
  unit,
  dayCount,
});

/** Which calendar days `own` counts against `above`, where both are in them. */
function daysCountedPhrase(own: RollingSetting, above: RollingSetting) {
  const [ours, theirs] = [own, above].map((of) => dayCountOf(of));
  return ours && theirs
    ? [`${dayCountText(ours)}, not ${dayCountText(theirs)}`]
    : [];
}

/** `own`'s length against `above`'s. */
const lengthPhrase = (
  own: Pick<RollingSetting, "length" | "runs">,
  above: Pick<RollingSetting, "length">,
) =>
  `${own.runs === "forward" ? "in" : "in any"} ${rollingLengthText(own.length)}, not ${rollingLengthText(above.length)}`;

/** Which way `own` runs against `above`. */
const runsPhrase = (
  own: Pick<RollingSetting, "runs">,
  above: Pick<RollingSetting, "runs">,
) => `${rollingRunsTexts[own.runs]}, not ${rollingRunsTexts[above.runs]}`;

/**
 * What `own` changes of `above`, the per-Rolling-period setting of the
 * layer above, both with their units resolved, a phrase each as the cell
 * says them: nothing where it changes nothing.
 */
export const rollingDifferences = (
  own: RollingSetting,
  above: RollingSetting,
): string[] => [
  ...(own.allowance !== above.allowance ||
  (own.unit ?? "days") !== (above.unit ?? "days")
    ? [amountPhrase(own, above)]
    : []),
  ...(countsAlike(countedIn(own), countedIn(above))
    ? []
    : daysCountedPhrase(own, above)),
  ...(own.length.count !== above.length.count ||
  own.length.unit !== above.length.unit
    ? [lengthPhrase(own, above)]
    : []),
  ...(own.runs !== above.runs ? [runsPhrase(own, above)] : []),
  ...(own.proRate !== above.proRate && !countsEveryDay(own.unit)
    ? [own.proRate ? "pro-rated" : "not pro-rated"]
    : []),
];

/** How many days `length` runs, to tell which of two is longer. */
const daysIn = (length: RollingSetting["length"]) => {
  const { start, end } = backwardPeriodOf(exampleDate, length);
  return dayNumber(end) - dayNumber(start) + 1;
};

/**
 * Where `own` gives less than `above`, the layer above's setting with its
 * unit resolved, a phrase for each: a smaller amount, when said and by the
 * same unit and Day count alone; a longer period to spread it over; one
 * running back from each day, which no two forward periods side by side are
 * held to; or turning pro-rating on where both count Working days or hours.
 * Nothing when it gives as much or more. A note, never a refusal.
 */
export const rollingLessThan = (
  own: Omit<RollingSetting, "allowance"> & { allowance?: number | undefined },
  above: RollingSetting,
): string[] => [
  ...(own.allowance !== undefined &&
  comparesWith(countedIn(own), countedIn(above)) &&
  own.allowance < above.allowance
    ? [amountPhrase({ ...own, allowance: own.allowance }, above)]
    : []),
  ...(daysIn(own.length) > daysIn(above.length)
    ? [lengthPhrase(own, above)]
    : []),
  ...(own.runs === "backward" && above.runs === "forward"
    ? [runsPhrase(own, above)]
    : []),
  ...proRatingLessThan(own, above),
];
