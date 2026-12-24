/**
 * Time off counted per Rolling period (ADR 0103): one module that works out
 * every figure of it when read, from the Type's Standing days and today's
 * Policy, so the card, the form, a request's card and the Tools can't
 * disagree; and the setting in words. Nothing is stored. Pure and
 * client-safe.
 */
import type { StandingDay } from "./balances.ts";
import { addDays, addMonths, dayNumber, shortDayText } from "./days.ts";
import { type EffectivePolicy, proRateByOf } from "./effective-policy.ts";
import {
  amountText,
  type DayUnit,
  type Family,
  rollingLengthText,
  type RollingSetting,
} from "./policies.ts";
import {
  allowanceOn,
  oneDayProRateExample,
  type ProRateBy,
} from "./pro-rating.ts";
import { countedText, dayInUnit } from "./units.ts";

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

/** A day the Balance is other than it was the day before. */
export interface RollingChange {
  on: string;
  /** What's left from that day. */
  left: number;
  /** How much more, or less, that is than the day before. */
  by: number;
  /** Whether leave drops out or comes into reach, or the Working pattern changes. */
  because: "leave" | "pattern";
}

/** Everything a Rolling period's Type comes to for a Worker. */
export interface RollingLeave {
  /** What every figure is in. */
  unit: DayUnit;
  /** Each day it counts, in date order, and how much of it is over. */
  days: RollingDay[];
  /**
   * What could be taken on `day` without it, or any leave after it, going
   * over: the least, over it and every later counted day whose period
   * holds it, of that day's Entitlement less what its period uses.
   */
  balanceOn(day: string): RollingBalance;
  /** Every day after `day` the Balance changes, in date order. */
  changesAfter(day: string): RollingChange[];
}

/**
 * What the Type with resolved `setting` comes to for a Worker, from `days`,
 * all its Standing days with neither an Occasion nor an Arrival, Requested
 * included, whatever Leave year they're in, and their Working patterns and
 * Full-time week (`proRateByOf`), by which each day's own pattern pro-rates
 * its amount. A day over counts as used, like any other, and over is
 * judged in date order. To see what leave asked for would do, add its days
 * and read both.
 */
export function rollingLeaveOf({
  setting,
  days,
  today,
  ...proRateBy
}: {
  setting: RollingSetting;
  days: readonly Pick<StandingDay, "state" | "date" | "amount" | "minutes">[];
  today: string;
} & ProRateBy): RollingLeave {
  const { unit = "days", allowance, length, proRate } = setting;
  const counted = days
    .map(dayInUnit(unit))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const entitlementOn = (day: string) =>
    proRate ? allowanceOn(day, allowance, proRateBy, unit) : allowance;

  /** What the period ending on `end` gives, uses and leaves. */
  const periodEnding = (end: string): RollingBalance => {
    const { start } = backwardPeriodOf(end, length);
    const entitlement = entitlementOn(end);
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
  };

  const amounts = new Map<string, number>();
  for (const { date, amount } of counted) {
    amounts.set(date, (amounts.get(date) ?? 0) + amount);
  }
  /** Each counted day's own period, and what it leaves. */
  const judged = [...amounts].map(([date, amount]) => ({
    date,
    amount,
    start: backwardPeriodOf(date, length).start,
    balance: periodEnding(date),
  }));

  const balanceOn = (day: string) =>
    judged
      .filter(({ date, start }) => date > day && start <= day)
      .reduce(
        (least, { balance }) => (balance.left < least.left ? balance : least),
        periodEnding(day),
      );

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
    unit,
    days: judged.map(({ date, amount, balance }) => ({
      date,
      amount,
      entitlement: balance.entitlement,
      over: Math.min(amount, Math.max(0, -balance.left)),
    })),
    balanceOn,
    changesAfter(day) {
      // The only days it can change: leave comes into reach, is taken, is
      // behind or drops out, or a Working pattern starts.
      const candidates = new Set([
        ...judged.flatMap(({ date, start }) => [
          start,
          date,
          addDays(date, 1),
          dropsOutOn(date),
        ]),
        ...(proRate ? proRateBy.patterns.map(({ from }) => from) : []),
      ]);
      const changes: RollingChange[] = [];
      let was = balanceOn(day).left;
      for (const on of [...candidates].sort()) {
        if (on <= day) continue;
        const { left } = balanceOn(on);
        if (left === was) continue;
        changes.push({
          on,
          left,
          by: left - was,
          because:
            entitlementOn(on) === entitlementOn(addDays(on, -1))
              ? "leave"
              : "pattern",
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
 * What each Type `policy` offers counted per Rolling period comes to for
 * its Worker, in its order: by `days`, their Standing days in every Leave
 * year with neither an Occasion nor an Arrival (`standingDays`), of any
 * Type, and the Working patterns of their `calendar`.
 */
export const rollingTypesOf = (
  policy: Pick<EffectivePolicy, "types" | "fullTimeWeek" | "standardDay">,
  {
    days,
    calendar,
    today,
  }: {
    days: readonly StandingDay[];
    calendar: PatternsHeld;
    today: string;
  },
) =>
  policy.types.flatMap(({ type, settings: { counting } }) =>
    counting.per === "rolling"
      ? [
          {
            type,
            setting: counting,
            leave: rollingLeaveOf({
              setting: counting,
              days: days.filter(({ typeId }) => typeId === type.id),
              today,
              ...proRateByOf(policy, calendar),
            }),
          },
        ]
      : [],
  );

/** Whether `policy` counts any Type per Rolling period, so its days are read. */
export const countsRolling = ({ types }: Pick<EffectivePolicy, "types">) =>
  types.some(({ settings }) => settings.counting.per === "rolling");

/**
 * A Rolling period's Type as its card shows it, read for today: its
 * Balance, and every date that changes.
 */
export interface RollingCard extends RollingBalance {
  typeId: string;
  typeName: string;
  family: Family;
  /** How long a period is, in words: "12 months". */
  length: string;
  unit: DayUnit;
  changes: RollingChange[];
}

/** The card of each of `types` (`rollingTypesOf`), read for `today`. */
export const rollingCardsOf = (
  types: ReturnType<typeof rollingTypesOf>,
  today: string,
): RollingCard[] =>
  types.map(({ type, setting, leave }) => ({
    typeId: type.id,
    typeName: type.name,
    family: type.family,
    length: rollingLengthText(setting.length),
    unit: leave.unit,
    ...leave.balanceOn(today),
    changes: leave.changesAfter(today),
  }));

/** Why a Balance changes, as its card says it: "1 day back", "4h fewer". */
export const rollingChangeText = (
  { by, because }: Pick<RollingChange, "by" | "because">,
  unit: DayUnit,
) =>
  because === "pattern"
    ? `${countedText(by, unit)} ${by < 0 ? "fewer" : "more"}, by a new Working pattern`
    : `${countedText(by, unit)} ${by < 0 ? "fewer" : "back"}`;

/** What's left, or how far over, in `unit`: "2 days left", "1 day over". */
export const rollingLeftText = (left: number, unit: DayUnit) =>
  `${countedText(left, unit)} ${left < 0 ? "over" : "left"}`;

/** The day the dialog's example is worked out from. */
const exampleDate = "2027-03-10";

/**
 * A Rolling period as an example in dates, as the Type dialog says it: "A
 * day taken on 10 Mar 2027 is counted with everything taken since 11 Mar
 * 2026."
 */
export const rollingExampleText = ({
  length,
}: Pick<RollingSetting, "length">) =>
  `A day taken on ${shortDayText(exampleDate)} is counted with everything taken since ${shortDayText(backwardPeriodOf(exampleDate, length).start)}.`;

/** What pro-rating a Rolling period's Allowance gives, as `oneDayProRateExample`. */
export const rollingProRateExample = (
  setting: Omit<Parameters<typeof oneDayProRateExample>[0], "on">,
) => oneDayProRateExample({ on: "on each day taken", ...setting });

/** `own`'s amount against `above`'s, each in its unit. */
const amountPhrase = (own: RollingSetting, above: RollingSetting) =>
  `${amountText(own.allowance, own.unit ?? "days")}, not ${amountText(above.allowance, above.unit ?? "days")}`;

/** `own`'s length against `above`'s. */
const lengthPhrase = (own: RollingSetting, above: RollingSetting) =>
  `in any ${rollingLengthText(own.length)}, not ${rollingLengthText(above.length)}`;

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
  ...(own.length.count !== above.length.count ||
  own.length.unit !== above.length.unit
    ? [lengthPhrase(own, above)]
    : []),
  ...(own.proRate !== above.proRate
    ? [own.proRate ? "pro-rated" : "not pro-rated"]
    : []),
];

/** How many days `length` runs, to tell which of two is longer. */
const daysIn = (length: RollingSetting["length"]) => {
  const { start, end } = backwardPeriodOf(exampleDate, length);
  return dayNumber(end) - dayNumber(start) + 1;
};

/**
 * Where `own` gives less than `above`, the layer above's setting in the
 * same unit, a phrase for each: a smaller amount, or a longer period to
 * spread it over. Nothing when it gives as much or more. A note, never a
 * refusal.
 */
export const rollingLessThan = (
  own: RollingSetting,
  above: RollingSetting,
): string[] => [
  ...(own.allowance < above.allowance ? [amountPhrase(own, above)] : []),
  ...(daysIn(own.length) > daysIn(above.length)
    ? [lengthPhrase(own, above)]
    : []),
];
