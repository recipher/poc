import { formatDate } from "@poc/ui/lib/date";

import {
  expectedText,
  notKnownText,
  overText,
  potAmountText,
} from "./balance-text.ts";
import type { Balance, StandingDay } from "./balances.ts";
import type { NoneYet } from "./none-yet.ts";
import type { CarriedPot, Leaves, Pot, Pots } from "./leaves.ts";
import {
  carriedSourceText,
  type CarriedUse,
  ordinarySourceText,
  partSourceText,
  partsTotalOfCarryOver,
  toLapse,
  wontLapseText,
} from "./carry-overs.ts";
import { dayBesideText } from "./days.ts";
import { leaveYearDatesText } from "./leave-year-names.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import { amountText, type LeaveYearUnit } from "./policies.ts";
import {
  lapsesAtEnd,
  lapsingToProtect,
  keptOfEach,
  yearUsesOf,
} from "./protected-days.ts";
import { serviceOfText, serviceText } from "./steps-text.ts";
import { dayInUnit, isOne } from "./units.ts";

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
  return `No ${typeName} until ${formatDate(from)}${when}.`;
}

/**
 * For an Approver deciding a request awaiting a decision, of the Type
 * `typeId` and `counted` days, a line for each Carry-over it uses days of
 * that would otherwise lapse in the year: what Standing `days` use of it on `today`
 * with the request, against without it. Nothing for carried days that
 * never expire, have expired or the Worker leaves by, those illness or family leave would keep, nor
 * where the request uses none of them.
 */
export function carriedUsedText(
  balances: readonly Balance[],
  typeId: string,
  counted: readonly { date: string; amount: number; minutes: number }[],
  days: readonly StandingDay[],
  today: string,
): string[] {
  return balances.flatMap((balance) => {
    const { type, bounds, cutFrom, entitlement, unit } = balance;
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
    const { carryOvers = [], uses = [], partUses = [] } = entitlement;
    if (carryOvers.length === 0) return [];
    // Use goes soonest to lapse first across them all (ADR 0085), so it's
    // worked out again without the request.
    const carried = carryOvers.reduce(
      (sum, carryOver) =>
        sum + Math.max(0, carryOver.days) + partsTotalOfCarryOver(carryOver),
      0,
    );
    const was = yearUsesOf({
      carryOvers,
      own: entitlement.days + (entitlement.lapse ?? 0) - carried,
      days: without,
      bounds,
      cutFrom,
      today,
      // It says only how many days each uses, which no Leaving date changes.
      leavingDate: null,
    });
    const savedOf = (
      use: CarriedUse | undefined,
      wasUse: CarriedUse | undefined,
      source: string,
      isProtected = false,
    ) =>
      // Days that outlast the year lapse nothing in it (ADR 0088).
      use &&
      wasUse &&
      !use.expired &&
      !use.keptOnLeaving &&
      use.expiryDate !== null &&
      use.expiryDate <= bounds.end
        ? [
            {
              days: use.used - wasUse.used,
              expiryDate: use.expiryDate,
              mayBeKept: lapsesAtEnd(use.expiryDate, isProtected, bounds),
              source,
            },
          ]
        : [];
    const saved = carryOvers.flatMap((carryOver, index) => [
      ...savedOf(uses[index], was.uses[index], ordinarySourceText(carryOver)),
      ...(carryOver.parts ?? []).flatMap((part, at) =>
        savedOf(
          partUses[index]?.[at],
          was.partUses[index]?.[at],
          partSourceText(part, carryOver),
          part.protectorTypeId !== null,
        ),
      ),
    ]);
    // Those the year's end would have kept anyway save nothing (ADR 0125).
    const mayBeKept = saved.filter((its) => its.mayBeKept);
    const used = mayBeKept.reduce((sum, { days }) => sum + days, 0);
    const lapsing = lapsingToProtect(entitlement, bounds);
    const keptOf = (days: number) =>
      keptOfEach(
        [{ useBy: bounds.end, days }],
        entitlement.protecting,
        balance,
      )[0]!;
    let kept = keptOf(lapsing + used) - keptOf(lapsing);
    for (const its of mayBeKept.reverse()) {
      const cut = Math.min(Math.max(0, its.days), kept);
      its.days -= cut;
      kept -= cut;
    }
    return saved.flatMap(({ days, expiryDate, source }) =>
      days > 0
        ? [
            `Uses ${daysText(days)} ${source}, which lapse after ${formatDate(expiryDate)}.`,
          ]
        : [],
    );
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
      if (entry.notKnownUntil) return notYetSureText(entry);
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
        ...notYetSureText(entry),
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

/**
 * What of `entry`'s Leave year isn't sure, where what the one before it earns
 * can be taken only from it (ADR 0125): that it can't be known yet, or that it
 * counts what's only expected.
 */
const notYetSureText = ({
  notKnownUntil,
  expected,
  bounds,
  unit = "days",
}: Leaves) =>
  notKnownUntil
    ? [notKnownText(bounds, notKnownUntil)]
    : expected
      ? [expectedText(expected, unit)]
      : [];

const notKnownYet = "Not known yet";

/** What's left of a Leave year before the request, "None yet" or not known. */
const beforeText = ({
  left,
  days,
  noneYet,
  notKnownUntil,
  unit = "days",
}: Leaves) =>
  noneYet && left + days === 0
    ? "None yet"
    : notKnownUntil
      ? notKnownYet
      : leftOrOverText(left + days, unit);

/** A Leave year's row in the Time off form's table, in words. */
export interface LeavesRow {
  /** Its dates. */
  leaveYear: string;
  /** What's left of it before the request. */
  has: string;
  /** The Step still to come its Allowance rests on: "5 years on 1 Jul 2027". */
  stepToCome?: string;
  /** Whether what it has is only expected to carry into it (ADR 0125). */
  expected?: true;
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
          stepToCome: `${serviceText(stepToCome.months)} on ${formatDate(stepToCome.reachedOn)}`,
        }),
        ...(entry.expected && { expected: true as const }),
        takes: leftOrOverText(days, unit),
        leaves: entry.notKnownUntil ? notKnownYet : leftOrOverText(left, unit),
        over: left < 0 && !entry.notKnownUntil,
      };
    }),
    beneath: leaves.flatMap((entry) => {
      const { noneYet, notKnownUntil, pots, bounds, unit = "days" } = entry;
      if (noneYet) return [noneUntilText(typeName, noneYet, unit, forApprover)];
      return [
        ...(pots && !notKnownUntil ? potsText(pots, bounds, unit) : []),
        ...notYetSureText(entry),
      ];
    }),
  };
}

/**
 * What's still to come of each Leave year a request falls in, for the
 * Approver deciding it: from when there's any where it gives nothing yet
 * (`noneUntilText`), said once of two that wait for the same day, or what
 * isn't sure of it yet (`notYetSureText`) and the Step its Allowance rests on
 * (`stepToComeText`).
 */
export const toComeText = (typeName: string, leaves: readonly Leaves[]) => [
  ...new Set(
    leaves.flatMap((entry) =>
      entry.noneYet
        ? [noneUntilText(typeName, entry.noneYet, entry.unit ?? "days", true)]
        : [...notYetSureText(entry), ...stepToComeText(entry, true)],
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
    ? `The Leave year to ${formatDate(bounds.end)}`
    : "That Leave year";
  return [
    `${year} has ${amountText(allowance, unit)} throughout${proRated ? ", before pro-rating" : ""}, for the ${serviceOfText(months)} reached on ${formatDate(reachedOn)}.`,
  ];
}

/** Names a Leave year by its last day. */
const inYearText = ({ bounds }: Pick<Leaves, "bounds">) =>
  ` in the Leave year to ${formatDate(bounds.end)}`;

/** Names `entry`'s Leave year when `leaves` cross one; nothing otherwise. */
const whichYearText = (entry: Leaves, leaves: readonly Leaves[]) =>
  leaves.length > 1 ? inYearText(entry) : "";

/** A warning for each Leave year a request has days in before they're earned, or can be taken. */
export const beforeEarnedText = (typeName: string, leaves: readonly Leaves[]) =>
  leaves.flatMap(({ beforeEarned, expected, unit = "days" }) =>
    beforeEarned
      ? [
          `That’s ${amountText(beforeEarned.more, unit)} more ${typeName} than ${expected ? "is expected to be usable" : beforeEarned.forNextYear ? "can be taken" : "will have been earned"} by ${formatDate(beforeEarned.on, { year: false })}.`,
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
        `That’s ${amountText(entry.more, entry.unit ?? "days")} more ${typeName} than is ${entry.expected ? "expected to be " : ""}left${whichYearText(entry, leaves)}.`,
    );

/**
 * What's left of each Leave year's Balance without a request and with it:
 * "Left: 22 days → 8 days over", or "Left: None yet → 2 days over". Nothing for
 * one whose figures can't be known yet.
 */
export const beforeAndAfterText = (leaves: readonly Leaves[]) =>
  leaves
    .filter(({ notKnownUntil }) => !notKnownUntil)
    .map(
      (entry) =>
        `Left${whichYearText(entry, leaves)}${entry.expected ? ", as expected" : ""}: ${beforeText(entry)} → ${leftOrOverText(entry.left, entry.unit ?? "days")}`,
    );

/** A pot's from and to: "3 → 1 left", "2 → 1 over", "5h → 0h left". */
const fromToText = ({ from, to }: Pot, unit: LeaveYearUnit) =>
  `${potAmountText(from, unit)} → ${potAmountText(Math.abs(to), unit)} ${to < 0 ? "over" : "left"}`;

/** Where a pot of carried days comes from, as `carriedSourceText` says it. */
const sourceText = ({ protectedBy, leftIn, expected }: CarriedPot) =>
  carriedSourceText(leftIn, protectedBy, expected);

/**
 * What a request takes of a pot, after how much: "carried from 2026", "from
 * protected by Sickness, from 2026".
 */
const takenFromText = (pot: CarriedPot) =>
  pot.protectedBy === undefined || pot.expected
    ? sourceText(pot)
    : `from ${sourceText(pot)}`;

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
        : pot.keptOnLeaving
          ? wontLapseText(pot.keptOnLeaving)
          : `use by ${dayBesideText(pot.expiryDate, bounds)}`
    }): ${fromToText(pot, unit)}`;
  const [first, ...rest] = [
    ...carried.map(potText),
    // None where all of this year's is for the next (ADR 0125).
    ...(thisYears.from === 0 && thisYears.days === 0
      ? []
      : [
          `${potAmountText(thisYears.days, unit)} from this year’s: ${fromToText(thisYears, unit)}`,
        ]),
    ...outlasting.map(potText),
  ];
  return [`In the Leave year to ${formatDate(bounds.end)}: ${first!}`, ...rest];
};

/**
 * A warning for each pot of carried days that will still lapse with the
 * request, saying where it has days after the expiry date that those
 * can't come from it. It leaves out the days the Leave year's end would keep.
 */
const lapsingText = ({ carried }: Pots, unit: LeaveYearUnit) =>
  carried.flatMap((pot) => {
    const { expiryDate, afterExpiry } = pot;
    // What's only expected has all the next Leave year to be used in.
    if (expiryDate === null || pot.expected) return [];
    const lapsing = toLapse({ ...pot, unused: pot.to });
    if (lapsing <= 0) return [];
    const source = sourceText(pot);
    return [
      `${afterExpiry ? `Days after ${formatDate(expiryDate, { year: false })} can’t come from those ${source}: ` : ""}${amountText(lapsing, unit)} ${source}${pot.protectedBy === undefined ? "" : ","} will lapse after ${formatDate(expiryDate)}.`,
    ];
  });
