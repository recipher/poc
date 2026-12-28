/**
 * What a request leaves of a Worker's Balances in words: the Time off form's
 * sentences, warnings and table, and an Approver's lines. Worked out by
 * `leavesOf`. Pure and client-safe.
 */
import { overText, potAmountText } from "./balance-text.ts";
import type { Balance, NoneYet, StandingDay } from "./balances.ts";
import type { CarriedPot, Leaves, Pot, Pots } from "./leaves.ts";
import {
  carriedSourceText,
  type CarriedUse,
  carriedUseOf,
  ordinarySourceText,
  partSourceText,
  partsTotalOfCarryOver,
} from "./carry-overs.ts";
import { dayBesideText, dayMonthText, shortDayText } from "./days.ts";
import { leaveYearDatesText } from "./leave-year-names.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import { amountText, type LeaveYearUnit } from "./policies.ts";
import { yearUsesOf } from "./protected-days.ts";
import { serviceOfText, serviceText } from "./steps-text.ts";
import { dayInUnit, isOne } from "./units.ts";

/**
 * What the Time off form and `request_leave`'s card say of days asked for in
 * a Leave year that gives nothing yet: "No Annual leave until 1 Apr 2027,
 * when 10 days are yours", or theirs `forApprover`.
 */
function noneUntilText(
  typeName: string,
  { from, days, earnedMonthly, amountUntold }: NoneYet,
  unit: LeaveYearUnit,
  forApprover: boolean,
) {
  const amount = amountText(days, unit);
  const are = isOne(days, unit) ? "is" : "are";
  const when = amountUntold
    ? ""
    : earnedMonthly
      ? `, when ${amount} start to be earned month by month`
      : `, when ${amount} ${are} ${forApprover ? "theirs" : "yours"}`;
  return `No ${typeName} until ${shortDayText(from)}${when}.`;
}

/**
 * For an Approver deciding a request awaiting a decision, of the Type
 * `typeId` and `counted` days, a line for each Carry-over it uses days of
 * that would otherwise lapse in the year: what Standing `days` use of it on `today`
 * with the request, against without it. Nothing for carried days that
 * never expire or have expired, nor where the request uses none of them.
 */
export function carriedUsedText(
  balances: readonly Balance[],
  typeId: string,
  counted: readonly { date: string; amount: number; minutes: number }[],
  days: readonly StandingDay[],
  today: string,
): string[] {
  return balances.flatMap(({ type, bounds, cutFrom, entitlement, unit }) => {
    if (type.id !== typeId) return [];
    const within = ({ date }: { date: string }) =>
      date >= bounds.start && date <= bounds.end;
    // Each day as the Balance's unit counts it: in hours, its minutes.
    const inUnit = dayInUnit(unit);
    const daysText = (amount: number) => amountText(amount, unit);
    // The year's Standing days without the request's: its own days taken
    // off, as negative amounts the use sums.
    const without = [
      ...days.filter((day) => day.typeId === typeId && within(day)),
      ...counted.filter(within).map(({ date, amount, minutes }) => ({
        typeId,
        date,
        amount: -amount,
        minutes: -minutes,
      })),
    ].map(inUnit);
    const { carryOvers = [], uses = [], partUses } = entitlement;
    if (partUses) {
      // With Protected days, use goes soonest to lapse first across them
      // all (ADR 0085): worked out again without the request.
      const positive = carryOvers.reduce(
        (sum, { days }) => sum + Math.max(0, days),
        0,
      );
      const kept = carryOvers.reduce(
        (sum, carryOver) => sum + partsTotalOfCarryOver(carryOver),
        0,
      );
      const was = yearUsesOf({
        carryOvers,
        own: entitlement.days + (entitlement.lapse ?? 0) - positive - kept,
        days: without,
        bounds,
        cutFrom,
        today,
      });
      const lapsing = (use: CarriedUse | undefined) =>
        use !== undefined &&
        !use.expired &&
        use.expiryDate !== null &&
        use.expiryDate <= bounds.end;
      return carryOvers.flatMap((carryOver, index) => {
        const use = uses[index];
        const ordinary =
          lapsing(use) && use!.used - was.uses[index]!.used > 0
            ? [
                `Uses ${daysText(use!.used - was.uses[index]!.used)} ${ordinarySourceText(carryOver)}, which lapse after ${shortDayText(use!.expiryDate!)}.`,
              ]
            : [];
        return [
          ...ordinary,
          ...(carryOver.parts ?? []).flatMap((part, partIndex) => {
            const partUse = partUses[index]?.[partIndex];
            const saved =
              (partUse?.used ?? 0) -
              (was.partUses[index]?.[partIndex]?.used ?? 0);
            return lapsing(partUse) && saved > 0
              ? [
                  `Uses ${daysText(saved)} ${partSourceText(part, carryOver)}, which lapse after ${shortDayText(partUse!.expiryDate!)}.`,
                ]
              : [];
          }),
        ];
      });
    }
    return carryOvers.flatMap((carryOver, index) => {
      const use = uses[index];
      // Days that outlast the year lapse nothing in it (ADR 0088).
      if (
        !use ||
        use.expired ||
        use.expiryDate === null ||
        use.expiryDate > bounds.end
      ) {
        return [];
      }
      const saved = use.used - carriedUseOf(carryOver, without, today).used;
      return saved > 0
        ? [
            `Uses ${daysText(saved)} ${ordinarySourceText(carryOver)}, which lapse after ${shortDayText(use.expiryDate)}.`,
          ]
        : [];
    });
  });
}

/**
 * What a request leaves of a Type's Balances (`leavesOf`), in sentences, a
 * Leave year at a time, and a warning for each it takes more of than is
 * left. A warning, never a refusal. Where a Leave year's Allowance rests on
 * a Step still to come, a sentence says so (`stepToComeText`), and one with
 * nothing in it says only from when there is (`noneUntilText`), to the
 * Worker or `forApprover`.
 */
export function leavesText(
  typeName: string,
  leaves: readonly Leaves[],
  { forApprover = false }: { forApprover?: boolean } = {},
) {
  return {
    leaves: leaves.flatMap((entry) => {
      const { noneYet, unit = "days" } = entry;
      if (noneYet) return [noneUntilText(typeName, noneYet, unit, forApprover)];
      return [
        ...(entry.pots
          ? potsText(entry.pots, entry.bounds, unit)
          : [
              `${
                entry.left < 0
                  ? `Leaves ${typeName} ${overText(-entry.left, unit)}`
                  : `Leaves ${amountText(entry.left, unit)} of ${typeName}`
              }${inYearText(entry)}.`,
            ]),
        ...stepToComeText(entry, leaves.length > 1),
      ];
    }),
    warnings: [
      ...beforeEarnedText(typeName, leaves),
      ...leaves.flatMap(({ pots, unit = "days" }) =>
        pots ? lapsingText(pots, unit) : [],
      ),
      ...moreThanLeftText(typeName, leaves),
    ],
  };
}

/** What's left, or how far over: "3 days", "2 days over". */
const leftOrOverText = (left: number, unit: LeaveYearUnit) =>
  left < 0 ? overText(-left, unit) : amountText(left, unit);

/** What's left of a Leave year before the request, or "None yet". */
const beforeText = ({ left, days, noneYet, unit = "days" }: Leaves) =>
  noneYet && left + days === 0 ? "None yet" : leftOrOverText(left + days, unit);

/** A Leave year's row in the Time off form's table, in words. */
export interface LeavesRow {
  /** Its dates. */
  leaveYear: string;
  /** What's left of it before the request. */
  has: string;
  /** The Step still to come its Allowance rests on: "5 years on 1 Jul 2027". */
  stepToCome?: string;
  takes: string;
  /** What's left of it with the request, or how far over. */
  leaves: string;
  over: boolean;
}

/**
 * What a request across Leave years leaves of each (`leavesOf`), as the Time
 * off form's table has it: a row for each, and the sentences of `leavesText`
 * no row holds, to say `beneath` it. Its warnings stay `leavesText`'s.
 */
export function leavesTableOf(
  typeName: string,
  leaves: readonly Leaves[],
  { forApprover = false }: { forApprover?: boolean } = {},
): { rows: LeavesRow[]; beneath: string[] } {
  return {
    rows: leaves.map((entry) => {
      const { bounds, days, left, stepToCome, unit = "days" } = entry;
      return {
        leaveYear: leaveYearDatesText(bounds),
        has: beforeText(entry),
        ...(stepToCome && {
          stepToCome: `${serviceText(stepToCome.months)} on ${shortDayText(stepToCome.reachedOn)}`,
        }),
        takes: leftOrOverText(days, unit),
        leaves: leftOrOverText(left, unit),
        over: left < 0,
      };
    }),
    beneath: leaves.flatMap(({ noneYet, pots, bounds, unit = "days" }) =>
      noneYet
        ? [noneUntilText(typeName, noneYet, unit, forApprover)]
        : pots
          ? potsText(pots, bounds, unit)
          : [],
    ),
  };
}

/**
 * What's still to come of each Leave year a request falls in, for the
 * Approver deciding it: from when there's any where it gives nothing yet
 * (`noneUntilText`), said once of two that wait for the same day, or the
 * Step its Allowance rests on (`stepToComeText`).
 */
export const toComeText = (typeName: string, leaves: readonly Leaves[]) => [
  ...new Set(
    leaves.flatMap((entry) =>
      entry.noneYet
        ? [noneUntilText(typeName, entry.noneYet, entry.unit ?? "days", true)]
        : stepToComeText(entry, true),
    ),
  ),
];

/**
 * What `entry`'s Leave year has throughout, where that rests on a Step
 * still to come (ADR 0105), by its last day where it's `named`: "That Leave
 * year has 30 days throughout, for the 5 years’ service reached on 1 Jul
 * 2027." Of a year with only a part of it, that it's before pro-rating.
 */
function stepToComeText(
  { stepToCome, bounds, unit = "days" }: Leaves,
  named: boolean,
) {
  if (!stepToCome) return [];
  const { allowance, months, reachedOn, proRated } = stepToCome;
  const year = named
    ? `The Leave year to ${shortDayText(bounds.end)}`
    : "That Leave year";
  return [
    `${year} has ${amountText(allowance, unit)} throughout${proRated ? ", before pro-rating" : ""}, for the ${serviceOfText(months)} reached on ${shortDayText(reachedOn)}.`,
  ];
}

/** Names a Leave year by its last day. */
const inYearText = ({ bounds }: Pick<Leaves, "bounds">) =>
  ` in the Leave year to ${shortDayText(bounds.end)}`;

/** Names `entry`'s Leave year when `leaves` cross one; nothing otherwise. */
const whichYearText = (entry: Leaves, leaves: readonly Leaves[]) =>
  leaves.length > 1 ? inYearText(entry) : "";

/** A warning for each Leave year a request has days in before they're earned. */
export const beforeEarnedText = (typeName: string, leaves: readonly Leaves[]) =>
  leaves.flatMap(({ beforeEarned, unit = "days" }) =>
    beforeEarned
      ? [
          `That’s ${amountText(beforeEarned.more, unit)} more ${typeName} than will have been earned by ${dayMonthText(beforeEarned.on)}.`,
        ]
      : [],
  );

/**
 * A warning for each Leave year a request takes more of than is left, but
 * where `beforeEarnedText` says as many aren't earned yet: they're the same
 * days, so it would say nothing more.
 */
export const moreThanLeftText = (typeName: string, leaves: readonly Leaves[]) =>
  leaves
    .filter(
      ({ more, beforeEarned, unit = "days" }) =>
        more > 0 &&
        (!beforeEarned ||
          amountText(beforeEarned.more, unit) !== amountText(more, unit)),
    )
    .map(
      (entry) =>
        `That’s ${amountText(entry.more, entry.unit ?? "days")} more ${typeName} than is left${whichYearText(entry, leaves)}.`,
    );

/**
 * What's left of each Leave year's Balance without a request and with it:
 * "Left: 22 days → 8 days over", or "Left: None yet → 2 days over".
 */
export const beforeAndAfterText = (leaves: readonly Leaves[]) =>
  leaves.map(
    (entry) =>
      `Left${whichYearText(entry, leaves)}: ${beforeText(entry)} → ${leftOrOverText(entry.left, entry.unit ?? "days")}`,
  );

/** A pot's from and to: "3 → 1 left", "2 → 1 over", "5h → 0h left". */
const fromToText = ({ from, to }: Pot, unit: LeaveYearUnit) =>
  `${potAmountText(from, unit)} → ${potAmountText(Math.abs(to), unit)} ${to < 0 ? "over" : "left"}`;

/** Where a pot of carried days comes from, as `carriedSourceText` says it. */
const sourceText = ({ protectedBy, leftIn }: CarriedPot) =>
  carriedSourceText(leftIn, protectedBy);

/**
 * What a request takes of a pot, after how much: "carried from 2026", "from
 * protected by Sickness, from 2026".
 */
const takenFromText = (pot: CarriedPot) =>
  pot.protectedBy === undefined ? sourceText(pot) : `from ${sourceText(pot)}`;

/**
 * Each pot a request takes from, a line each, in the order it takes them:
 * carried days first, their dates as `dayBesideText` says them beside the
 * Leave year `bounds`, which the first line names.
 */
const potsText = (
  { carried, thisYears, outlasting = [] }: Pots,
  bounds: LeaveYearBounds,
  unit: LeaveYearUnit,
) => {
  const potText = (pot: CarriedPot) =>
    `${potAmountText(pot.days, unit)} ${takenFromText(pot)} (${
      pot.expiryDate === null
        ? pot.protectedBy === undefined
          ? "never expire"
          : "kept for good"
        : `use by ${dayBesideText(pot.expiryDate, bounds)}`
    }): ${fromToText(pot, unit)}`;
  const [first, ...rest] = [
    ...carried.map(potText),
    `${potAmountText(thisYears.days, unit)} from this year’s: ${fromToText(thisYears, unit)}`,
    ...outlasting.map(potText),
  ];
  return [
    `In the Leave year to ${shortDayText(bounds.end)}: ${first!}`,
    ...rest,
  ];
};

/**
 * A warning for each pot of carried days that will still lapse with the
 * request, saying where it has days after the expiry date that those
 * can't come from it.
 */
const lapsingText = ({ carried }: Pots, unit: LeaveYearUnit) =>
  carried.flatMap((pot) => {
    const { expiryDate, to, afterExpiry } = pot;
    if (expiryDate === null || to <= 0) return [];
    const source = sourceText(pot);
    return [
      `${afterExpiry ? `Days after ${dayMonthText(expiryDate)} can’t come from those ${source}: ` : ""}${amountText(to, unit)} ${source}${pot.protectedBy === undefined ? "" : ","} will lapse after ${shortDayText(expiryDate)}.`,
    ];
  });
