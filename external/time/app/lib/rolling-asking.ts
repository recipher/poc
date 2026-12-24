/**
 * What asking for Time off does to a Rolling period (ADR 0103), as the form
 * says it before it's sent and a request's card says it to an Approver: what
 * could be taken on its first day, or, running forward, how much falls in
 * each period and where it starts a new one; how many of its days are over;
 * and the leave already there it would put over. Every figure is
 * `rollingLeaveOf`'s, the card's own, read without the days asked for and
 * with them. Pure and client-safe.
 */
import type { StandingDay } from "./balances.ts";
import { datesNamed, shortDayText } from "./days.ts";
import { type EffectivePolicy, proRateByOf } from "./effective-policy.ts";
import type { DayUnit, Family } from "./policies.ts";
import { type RollingSetting, rollingSpanText } from "./rolling-setting.ts";
import type { ProRateBy } from "./pro-rating.ts";
import {
  type RollingAdjustment,
  rollingAdjustmentsIn,
} from "./rolling-adjustments.ts";
import {
  countsRolling,
  type DatedAmount,
  onePeriodText,
  periodDatesText,
  rollingLeaveOf,
  type RollingPeriod,
} from "./rolling-periods.ts";
import { type CountedDay, stateNames, type StandingState } from "./time-off.ts";
import { countedText, dayInUnit, fromToAmounts } from "./units.ts";

/** A Standing day, as a Rolling period counts it. */
type HeldDay = Pick<StandingDay, "state" | "date" | "amount" | "minutes">;

/**
 * What new Time off of a Type counted per Rolling period is judged with:
 * its setting, the Worker's Standing days of it in every Leave year, the
 * Adjustments to it, in its unit, and their Full-time week.
 */
export interface RollingOffered {
  setting: RollingSetting;
  days: readonly HeldDay[];
  adjustments: readonly DatedAmount[];
  fullTimeWeek: ProRateBy["fullTimeWeek"];
}

/**
 * `RollingOffered` for each Type `policy` counts per Rolling period, by its
 * id, from `days`, the Worker's Standing days of any Type with neither an
 * Occasion nor an Arrival, the Adjustments to any Type's Rolling periods,
 * and their `calendar`.
 */
export const rollingOfferedOf = (
  policy: Pick<EffectivePolicy, "types" | "fullTimeWeek" | "standardDay">,
  days: readonly StandingDay[],
  adjustments: readonly RollingAdjustment[],
  calendar: Parameters<typeof proRateByOf>[1],
): Map<string, RollingOffered> => {
  if (!countsRolling(policy)) return new Map();
  const { fullTimeWeek } = proRateByOf(policy, calendar);
  return new Map(
    policy.types.flatMap(({ type, settings: { counting } }) =>
      counting.per === "rolling"
        ? [
            [
              type.id,
              {
                setting: counting,
                days: days
                  .filter(({ typeId }) => typeId === type.id)
                  .map(({ state, date, amount, minutes }) => ({
                    state,
                    date,
                    amount,
                    minutes,
                  })),
                // Neither why nor by whom, which the form never says.
                adjustments: rollingAdjustmentsIn(
                  adjustments,
                  type.id,
                  counting.unit ?? "days",
                  { policy, patterns: calendar.patterns },
                ).map(({ date, amount }) => ({ date, amount })),
                fullTimeWeek,
              },
            ] as const,
          ]
        : [],
    ),
  );
};

/**
 * `days`, a Type's Standing days, without `counted`, those of a request
 * among them. Two alike count alike, so whichever goes makes no difference.
 */
export function otherDaysOf(
  days: readonly HeldDay[],
  counted: readonly CountedDay[],
): HeldDay[] {
  const others = [...days];
  for (const { date, amount, minutes } of counted) {
    const own = others.findIndex(
      (day) =>
        day.state === "requested" &&
        day.date === date &&
        day.amount === amount &&
        day.minutes === minutes,
    );
    if (own >= 0) others.splice(own, 1);
  }
  return others;
}

/** A forward period some of what's asked for falls in. */
export interface PeriodAsked extends RollingPeriod {
  /** How much of what's asked for falls in it. */
  amount: number;
  /** What it leaves, that counted. */
  left: number;
  /** Whether it opens only once what's asked for is counted. */
  opened: boolean;
  /** The day a period would otherwise open that this one now holds. */
  insteadOf: string | undefined;
}

/** What asking for Time off does to its Type's Rolling periods. */
export interface RollingAsking {
  unit: DayUnit;
  length: RollingSetting["length"];
  runs: RollingSetting["runs"];
  /** Forward, each period it falls in, in date order; none backward. */
  periods: PeriodAsked[];
  /** Its first day, which `before` and `after` are read for. */
  from: string;
  /** What could be taken that day without it: below nothing when over. */
  before: number;
  /** And with it. */
  after: number;
  /** How much of what's asked for is over, and on which days. */
  over: {
    amount: number;
    dates: string[];
    /** What those days' periods give, or none where they differ. */
    given: number | undefined;
  };
  /** The days already there it puts over, or further over, by state. */
  puts: { state: StandingState; dates: string[] }[];
}

/** The states leave put over is named by, in that order. */
const states = ["approved", "recorded", "requested"] as const;

/**
 * What asking for the counted days `asked`, `from` its first day, does to
 * `rolling`, whose days hold none of them, by the Worker's `patterns`. Over
 * is judged in date order, so it may be days already there that go over.
 */
export function askingInRolling({
  rolling: { setting, days, adjustments, fullTimeWeek },
  asked,
  from,
  patterns,
  today,
}: {
  rolling: RollingOffered;
  asked: readonly CountedDay[];
  from: string;
  patterns: ProRateBy["patterns"];
  today: string;
}): RollingAsking {
  const leaveOf = (counted: readonly HeldDay[]) =>
    rollingLeaveOf({
      setting,
      days: counted,
      adjustments,
      patterns,
      fullTimeWeek,
      today,
    });
  const without = leaveOf(days);
  const having = leaveOf([
    ...days,
    ...asked.map((day) => ({ ...day, state: "requested" as const })),
  ]);
  const { unit } = having;
  const overWithout = new Map(
    without.days.map(({ date, over }) => [date, over]),
  );
  const askedOn = new Map<string, number>();
  for (const { date, amount } of asked.map(dayInUnit(unit))) {
    askedOn.set(date, (askedOn.get(date) ?? 0) + amount);
  }
  const own: { date: string; amount: number; entitlement: number }[] = [];
  const put = new Set<string>();
  for (const { date, over, entitlement } of having.days) {
    const more = over - (overWithout.get(date) ?? 0);
    // On a day shared with other leave, what's asked for goes over first.
    const amount = Math.min(more, askedOn.get(date) ?? 0);
    if (amount > 0) own.push({ date, amount, entitlement });
    if (more > amount) put.add(date);
  }
  const openedWithout = without.periods.map(({ start }) => start);
  return {
    unit,
    length: setting.length,
    runs: setting.runs,
    periods: having.periods.flatMap(({ start, end, left }) => {
      let amount = 0;
      for (const [date, on] of askedOn) {
        if (start <= date && date <= end) amount += on;
      }
      if (amount === 0) return [];
      const opened = !openedWithout.includes(start);
      return [
        {
          start,
          end,
          amount,
          left,
          opened,
          insteadOf: opened
            ? openedWithout.find((day) => start < day && day <= end)
            : undefined,
        },
      ];
    }),
    from,
    before: without.balanceOn(from).left,
    after: having.balanceOn(from).left,
    over: {
      amount: own.reduce((sum, { amount }) => sum + amount, 0),
      dates: own.map(({ date }) => date),
      given: own.every(({ entitlement }) => entitlement === own[0]!.entitlement)
        ? own[0]?.entitlement
        : undefined,
    },
    puts: states.flatMap((state) => {
      const dates = [
        ...new Set(
          days
            .filter((day) => day.state === state && put.has(day.date))
            .map(({ date }) => date),
        ),
      ].sort();
      return dates.length > 0 ? [{ state, dates }] : [];
    }),
  };
}

/** "2 days in the 12 months 8 Jun 2026 – 7 Jun 2027". */
const inPeriodText = (
  { amount, ...dates }: PeriodAsked,
  { unit, length }: Pick<RollingAsking, "unit" | "length">,
) =>
  `${countedText(amount, unit)} in the ${onePeriodText(length)} ${periodDatesText(dates)}`;

/**
 * Where it falls, a sentence each. Backward, what could be taken on its
 * first day: "On 3 May 2027, 5 days could be taken." Forward, how much
 * falls in each period and what that leaves: "2 days in the 12 months 8 Jun
 * 2026 – 7 Jun 2027, leaving 1 day."
 */
export const fallsInText = (
  asking: Pick<
    RollingAsking,
    "runs" | "periods" | "from" | "before" | "unit" | "length"
  >,
): string[] =>
  asking.runs === "forward"
    ? asking.periods.map(
        (period) =>
          `${inPeriodText(period, asking)}, leaving ${countedText(Math.max(0, period.left), asking.unit)}.`,
      )
    : [
        `On ${shortDayText(asking.from)}, ${countedText(Math.max(0, asking.before), asking.unit)} could be taken.`,
      ];

/**
 * Each forward period it starts, and the day one would have started
 * without it: "Starts a new 12 months on 8 Mar 2027, not 14 Jun 2027."
 */
export const startsNewText = ({
  periods,
  length,
}: Pick<RollingAsking, "periods" | "length">): string[] =>
  periods
    .filter(({ opened }) => opened)
    .map(
      ({ start, insteadOf }) =>
        `Starts a new ${onePeriodText(length)} on ${shortDayText(start)}${insteadOf === undefined ? "" : `, not ${shortDayText(insteadOf)}`}.`,
    );

/**
 * What's left without it and with it. Backward, on its first day: "Left on 3
 * May 2027: 5 days → 1 day over". Forward, in each period it falls in: "2
 * days in the 12 months 8 Jun 2026 – 7 Jun 2027, left: 3 days → 1 day".
 */
export const leftInRollingText = (asking: RollingAsking): string[] =>
  asking.runs === "forward"
    ? asking.periods.map(
        (period) =>
          `${inPeriodText(period, asking)}, left: ${fromToAmounts(period.left + period.amount, period.left, asking.unit)}`,
      )
    : [
        `Left on ${shortDayText(asking.from)}: ${fromToAmounts(asking.before, asking.after, asking.unit)}`,
      ];

/**
 * What it puts over, a warning each and never a refusal: its own days, then
 * those already there, named as its Type's `family` is; or, where no day is
 * any further over, that what's left is.
 */
export function overRollingText(
  { unit, length, runs, from, before, after, over, puts }: RollingAsking,
  family: Family,
): string[] {
  const given =
    over.given === undefined
      ? "what’s given"
      : `the ${countedText(Math.max(0, over.given), unit)} given`;
  const warnings = [
    ...(over.amount > 0
      ? [
          `${countedText(over.amount, unit)} over ${given} ${rollingSpanText({ length, runs })}: ${datesNamed(over.dates)}.`,
        ]
      : []),
    ...puts.map(
      ({ state, dates }) =>
        `Puts ${family} already ${stateNames[state]} over too: ${datesNamed(dates)}.`,
    ),
  ];
  return warnings.length === 0 && after < 0 && after < before
    ? [
        `With ${family} already here, ${countedText(after, unit)} over on ${shortDayText(from)}.`,
      ]
    : warnings;
}
