/**
 * Pro-rating by Working pattern (ADR 0069, 0086): a Worker's Allowance
 * is pro-rated by their Working patterns against their Policy's Full-time
 * week, period by period across the Leave year, worked out when read and
 * never stored. Pure and client-safe.
 */
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

import { addDays, dayNumber } from "./days.ts";
import {
  amountText,
  daysText,
  type DayUnit,
  type FullTimeWeek,
  fullTimeWeekText,
  hoursText,
  type LeaveYearUnit,
} from "./policies.ts";
import {
  byUnit,
  countsEveryDay,
  roundedUpIn,
  type Unit,
} from "./unit-facts.ts";
import {
  byDate,
  patternOn,
  totalOf,
  type WorkingPattern,
} from "./working-patterns.ts";

/**
 * What an Allowance is pro-rated by: the Worker's Working patterns, the
 * whole dated series, and their Full-time week; and, for a Leave year's
 * alone, whether more than full-time scales it up (`isScaledUp`).
 */
export interface ProRateBy {
  patterns: readonly WorkingPattern[];
  fullTimeWeek: FullTimeWeek;
  scalesUp?: boolean | undefined;
}

/**
 * One period of a Leave year, between the Start date, the Leaving date and
 * each pattern's date: its first and last days, how many calendar days it
 * has, the ratio it pro-rates by, and the pattern in force through it, or
 * `null` before the first, at a ratio of 1.
 */
export interface ProRatedPeriod {
  from: string;
  to: string;
  days: number;
  ratio: number;
  patternId: string | null;
}

/**
 * The ratio `pattern` pro-rates by against `fullTimeWeek`, in `unit`: its
 * days a week over the Full-time week's days, or in hours its hours a week
 * over the Full-time week's hours, averaged over the cycle: above 1 for
 * more than full-time.
 */
const uncappedRatioOf = (
  pattern: Pick<WorkingPattern, "weeks" | "minutes">,
  fullTimeWeek: FullTimeWeek,
  unit: LeaveYearUnit,
): number =>
  byUnit(unit, {
    days: () =>
      pattern.minutes.filter((minutes) => minutes > 0).length /
      (pattern.weeks * fullTimeWeek.days),
    hours: () =>
      totalOf(pattern.minutes) / (pattern.weeks * fullTimeWeek.minutes),
    // A part-timer's days off count too (ADR 0119).
    calendarDays: () => 1,
  });

/**
 * As `uncappedRatioOf`, above 1 only where it `scalesUp`: what a Leave year
 * pro-rates by.
 */
const ratioOf = (
  scalesUp: boolean,
  ...of: Parameters<typeof uncappedRatioOf>
): number => {
  const ratio = uncappedRatioOf(...of);
  return scalesUp ? ratio : Math.min(1, ratio);
};

/**
 * What `allowance` in `unit` comes to by the pattern in force on `day`
 * alone, up as well as down, as one for an Occasion or a Rolling period
 * is pro-rated (ADR 0103): the whole of it where none is in force yet.
 */
export function allowanceOn(
  day: string,
  allowance: number,
  { patterns, fullTimeWeek }: ProRateBy,
  unit: LeaveYearUnit,
): number {
  const pattern = patternOn(patterns, day);
  return pattern
    ? proRatedAmount(
        allowance,
        uncappedRatioOf(pattern, fullTimeWeek, unit),
        unit,
      )
    : allowance;
}

/**
 * The periods from `from` to `to`, inclusive, split at each of `by`'s
 * patterns' dates, each with its ratio in `unit`: none when `to` is before
 * `from`.
 */
export function periodsOf(
  from: string,
  to: string,
  { patterns, fullTimeWeek, scalesUp = false }: ProRateBy,
  unit: LeaveYearUnit,
): ProRatedPeriod[] {
  if (to < from) return [];
  const starts = [
    from,
    ...byDate(patterns)
      .map((pattern) => pattern.from)
      .filter((date) => date > from && date <= to),
  ];
  return starts.map((start, index) => {
    const end =
      index + 1 < starts.length ? addDays(starts[index + 1]!, -1) : to;
    const pattern = patternOn(patterns, start);
    return {
      from: start,
      to: end,
      days: dayNumber(end) - dayNumber(start) + 1,
      ratio: pattern ? ratioOf(scalesUp, pattern, fullTimeWeek, unit) : 1,
      patternId: pattern ? pattern.id : null,
    };
  });
}

/** `periods` with the first of them running from `from`, on or before it does. */
export const periodsBackTo = (
  from: string,
  [first, ...later]: readonly ProRatedPeriod[],
): ProRatedPeriod[] =>
  first
    ? [
        {
          ...first,
          from,
          days: dayNumber(first.to) - dayNumber(from) + 1,
        },
        ...later,
      ]
    : [];

/** `periods` with the last of them running to `to`, on or after it does. */
export const periodsOnTo = (
  to: string,
  periods: readonly ProRatedPeriod[],
): ProRatedPeriod[] =>
  periods.map((period, index) =>
    index < periods.length - 1
      ? period
      : { ...period, to, days: dayNumber(to) - dayNumber(period.from) + 1 },
  );

/**
 * The ratio `periods` pro-rate by together: each period's ratio weighted
 * by its days, 1 with none. What a closed Leave year pro-rates its
 * Carry-over cap by.
 */
export function ratioOver(periods: readonly ProRatedPeriod[]): number {
  const days = periods.reduce((total, period) => total + period.days, 0);
  if (days === 0) return 1;
  return (
    periods.reduce((total, period) => total + period.days * period.ratio, 0) /
    days
  );
}

/**
 * `amount` in `unit` × `ratio`, rounded up in the Worker's favour: to a
 * half day, or in hours to a whole minute. A hair under a whole part is
 * taken as it, so a ratio's float error never adds one.
 */
export function proRatedAmount(
  amount: number,
  ratio: number,
  unit: LeaveYearUnit,
) {
  return roundedUpIn(unit, amount * ratio);
}

/**
 * A Full-time week where no Policy sets one: the Worker's Working week,
 * each day a Standard day (`standardDay` minutes) long.
 */
export const fullTimeWeekOf = (
  set: FullTimeWeek | null,
  workingWeek: readonly IsoWeekday[],
  standardDay: number,
): FullTimeWeek =>
  set ?? {
    days: workingWeek.length,
    minutes: workingWeek.length * standardDay,
  };

/** What the Type dialog says where nobody's Allowance is pro-rated. */
const wholeForAll =
  "Every Worker gets the whole Allowance, whatever their Working pattern.";

/**
 * The week the dialogs work a Policy's amounts out by, for no one Worker:
 * its `fullTimeWeek`, or where none is set Monday to Friday at the Standard
 * day `standardDay`, which `where` then says.
 */
export const exampleWeekOf = (
  fullTimeWeek: FullTimeWeek | null,
  standardDay: number,
) =>
  fullTimeWeek
    ? { week: fullTimeWeek, where: "" }
    : {
        week: { days: 5, minutes: 5 * standardDay },
        where: ", where the Working week is Monday to Friday",
      };

/** The part-time Worker the Type dialog works its pro-rating example for. */
const partTimer = { text: "Mon–Thu, 7h 30m a day", days: 4, minutes: 1800 };

/**
 * What pro-rating gives a part-time Worker (Mon to Thu, 7h 30m a day) of
 * `allowance` in `unit`, as the Type dialog says it, against the Policy's
 * `fullTimeWeek`, or where none is set a Working week of Monday to Friday
 * at the Standard day `standardDay`; or that nobody's is pro-rated.
 */
export function proRateExample({
  proRate,
  allowance,
  unit,
  fullTimeWeek,
  standardDay,
}: {
  proRate: boolean;
  allowance: number | undefined;
  unit: LeaveYearUnit;
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
}) {
  if (!proRate) return wholeForAll;
  const against = `Against the Full-time week (${fullTimeWeekText(fullTimeWeek, standardDay)})`;
  if (allowance === undefined) return `${against}.`;
  const { week, where } = exampleWeekOf(fullTimeWeek, standardDay);
  const ratio = Math.min(
    1,
    byUnit(unit, {
      days: () => partTimer.days / week.days,
      hours: () => partTimer.minutes / week.minutes,
      calendarDays: () => 1,
    }),
  );
  const share = proRatedAmount(allowance, ratio, unit);
  return `${against}: a Worker on ${partTimer.text}${where}, gets ${amountText(share, unit)} of ${amountText(allowance, unit)}.`;
}

/**
 * What a Worker on `days` a week gets of `allowance` in `unit`, against
 * `week`, up as well as down, with their week as an example says it: in
 * hours, each of their days is as long as a full-time one.
 */
const exampleShareOf = (
  days: number,
  allowance: number,
  unit: DayUnit,
  week: FullTimeWeek,
) => ({
  week: byUnit(unit, {
    days: () => daysText(days),
    hours: () =>
      `${daysText(days)} (${hoursText((days * week.minutes) / week.days)})`,
  }),
  share: proRatedAmount(allowance, days / week.days, unit),
});

/**
 * What someone on 6 days a week gets of `allowance` in `unit` a Leave year,
 * or of an amount not given, where it `scalesUp` or not, as the Type dialog
 * says it: against the Full-time week, as `proRateExample` is.
 */
export function scaledUpExample({
  scalesUp,
  allowance,
  unit,
  fullTimeWeek,
  standardDay,
}: {
  scalesUp: boolean;
  allowance: number | undefined;
  unit: DayUnit;
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
}) {
  if (allowance === undefined) {
    return scalesUp
      ? "A Worker on more than the Full-time week gets more than the Allowance."
      : "Nobody gets more than the Allowance.";
  }
  const { week: full, where } = exampleWeekOf(fullTimeWeek, standardDay);
  const { week, share } = exampleShareOf(6, allowance, unit, full);
  const gets = amountText(scalesUp ? share : Math.min(allowance, share), unit);
  return `Of ${amountText(allowance, unit)}, a Worker on ${week} a week gets ${gets}${where}${scalesUp ? "" : ": nobody gets more than the Allowance"}.`;
}

/** The days a week worked by the two Workers a pro-rating example is for. */
const exampleDays = [4, 6] as const;

/**
 * What pro-rating by one day's pattern, the day `on` says, gives of
 * `allowance` in `unit`, or of an amount not given, to someone on 4 days and someone on 6, as the Type dialog says
 * it, against the Policy's `fullTimeWeek`, or where none is set a Working
 * week of Monday to Friday at the Standard day `standardDay`; or that
 * nobody's is pro-rated. Never capped at the Allowance, as a Leave year's
 * is unless its Type scales up, which `yearsScaleUp` says some Type does.
 */
export function oneDayProRateExample({
  on,
  proRate,
  allowance,
  unit,
  fullTimeWeek,
  standardDay,
  yearsScaleUp = false,
}: {
  /** Whose pattern counts: "on each day taken". */
  on: string;
  proRate: boolean;
  allowance: number | undefined;
  unit: DayUnit;
  fullTimeWeek: FullTimeWeek | null;
  standardDay: number;
  /** Whether any Type of the Policy scales up per Leave year. */
  yearsScaleUp?: boolean;
}) {
  if (!proRate) return wholeForAll;
  const against = `By their pattern ${on}, against the Full-time week (${fullTimeWeekText(fullTimeWeek, standardDay)}).`;
  const uncapped = yearsScaleUp
    ? "Per Leave year, only a Type set to scale up gives more than the Allowance."
    : "Per Leave year, nobody gets more than the Allowance.";
  if (allowance === undefined) return `${against} ${uncapped}`;
  const { week, where } = exampleWeekOf(fullTimeWeek, standardDay);
  const [fewer, more] = exampleDays.map((days) => {
    const example = exampleShareOf(days, allowance, unit, week);
    return { ...example, share: amountText(example.share, unit) };
  });
  return `${against} Of ${amountText(allowance, unit)}, a Worker on ${fewer!.week} gets ${fewer!.share}, and one on ${more!.week} ${more!.share}${where}. ${uncapped}`;
}

/**
 * Whether turning pro-rating on gives part-time Workers less than `above`,
 * which gives the Allowance whole: only where both count Working days or
 * hours, since a part-timer's days off already count in weeks or calendar
 * days.
 */
export const proRatingLessThan = (
  own: { proRate: boolean; unit?: Unit | undefined },
  above: { proRate: boolean; unit?: Unit | undefined },
): string[] =>
  own.proRate &&
  !above.proRate &&
  !countsEveryDay(own.unit) &&
  !countsEveryDay(above.unit)
    ? ["pro-rated, not given whole"]
    : [];
