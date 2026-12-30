/**
 * What the next Leave year is expected to have carried into it, where what
 * this one earns can be taken only from it (ADR 0125): the Carry-over this
 * one's end would make as things stand, marked as expected. Never stored: the
 * one fixed when the year ends takes its place. Pure and client-safe.
 */
import type { AmountUnit } from "./average-working-day.ts";
import type { Adjustment, Balance, Entitlement } from "./balances.ts";
import {
  type CarriedUse,
  type CarryOver,
  isTierPart,
  makesCarryOver,
  partsTotalOfCarryOver,
  ruleEnding,
} from "./carry-overs.ts";
import { dayCountField } from "./day-counts.ts";
import { addDays } from "./days.ts";
import {
  type LeaveYearBounds,
  leaveYearHolding,
  type WorkerLeaveYear,
  type WorkerLeaveYears,
} from "./leave-year.ts";
import type { CarryOverRule, Type } from "./policies.ts";
import { proRatedRule } from "./pro-rated-rule.ts";
import {
  fillCarryOver,
  lapsingToProtect,
  passingOf,
} from "./protected-days.ts";

/** The one id every expected Carry-over has, as none is stored. */
const expectedId = "expected";

/**
 * How a Leave year still to come stands to the one `today` falls in: the one
 * right after it, whose Carry-over comes out of `from`, or a later one, of
 * which nothing can be known until `knownFrom`. Nothing once it has begun.
 */
export function yearAhead(
  leaveYears: WorkerLeaveYears,
  { start }: LeaveYearBounds,
  today: string,
): { from: WorkerLeaveYear } | { knownFrom: string } | undefined {
  if (today >= start) return undefined;
  const from = leaveYearHolding(leaveYears, addDays(start, -1));
  return today < from.bounds.start
    ? { knownFrom: from.bounds.start }
    : { from };
}

/**
 * The Carry-over the end of the Leave year `from` would make of the Type with
 * `typeId`, by its Policy's `rule`, just as `makeCarryOvers` fills it. What's
 * left is the Entitlement it closes with (`closing`) less all its Standing
 * Time off, `days`. `covered` gives what each protecting Type covered in it.
 * None where it makes none, as they leave by then; one of nothing where it
 * would carry nothing, so that a request yet to be counted can still take it
 * below (`withLessExpected`).
 */
export function expectedCarryOver({
  typeId,
  types,
  from,
  rule: policyRule,
  closing,
  days,
  counts,
  covered,
  employment,
  adjustments,
}: {
  typeId: string;
  types: readonly { type: Pick<Type, "id" | "name"> }[];
  from: WorkerLeaveYear;
  rule: CarryOverRule;
  closing: Entitlement;
  days: readonly { date: string; amount: number }[];
  counts: AmountUnit;
  covered: (rule: CarryOverRule) => number;
  employment: { startDate: string; leavingDate: string | null };
  adjustments: readonly Adjustment[];
}): CarryOver | undefined {
  const { bounds, cutFrom } = from;
  const { unit, dayCount } = counts;
  if (!makesCarryOver(employment, typeId, bounds, adjustments)) {
    return undefined;
  }
  const rule = ruleEnding(policyRule, cutFrom);
  const anchor = addDays(bounds.end, 1);
  const left =
    closing.days -
    days.reduce(
      (sum, { date, amount }) =>
        date >= bounds.start && date <= bounds.end ? sum + amount : sum,
      0,
    );
  const filled = fillCarryOver({
    left,
    rule: proRatedRule(rule, closing, unit),
    anchor,
    employed: true,
    passing: passingOf(closing.carryOvers ?? [], closing, from),
    protectors: rule.protectedBy.map((protector) => ({
      ...protector,
      name:
        types.find(({ type }) => type.id === protector.typeId)?.type.name ??
        protector.typeId,
      covered: covered({ ...rule, protectedBy: [protector] }),
      coveredInWeeks: 0,
    })),
    lapsing: lapsingToProtect(closing, bounds, true),
  });
  const parts = filled.parts.filter((part) => part.days > 0);
  return {
    id: expectedId,
    expected: true,
    typeId,
    yearFirstDay: bounds.start,
    yearLastDay: bounds.end,
    anchor,
    ...(cutFrom && { cutFrom }),
    ...(unit !== "days" && { unit }),
    ...dayCountField(dayCount),
    rule,
    allowance: closing.allowance,
    takenNextYear: true,
    leftOver: filled.left,
    days: filled.days,
    ...(parts.length > 0 && { parts }),
  };
}

/** What of a Balance is only expected: how much, below nothing for a deficit, and the Leave year it's to come from. */
export interface Expected {
  days: number;
  leftIn: LeaveYearBounds;
}

/** What of `entitlement` is only expected to carry into it, if any. */
export function expectedIn({
  carryOvers = [],
}: Pick<Entitlement, "carryOvers">): Expected | undefined {
  const carryOver = carryOvers.find(({ expected }) => expected);
  return (
    carryOver && {
      days: carryOver.days + partsTotalOfCarryOver(carryOver),
      leftIn: { start: carryOver.yearFirstDay, end: carryOver.yearLastDay },
    }
  );
}

/**
 * `balance` with fewer days expected to carry into it, as a request across the
 * two Leave years takes them first: `fromProtected` of those the first's end
 * would newly protect, and `early` of the rest: the days passing through, the
 * soonest to lapse first, then what the rule's first Tier carries, then the
 * other parts, the last filled first. Beyond them all it's a deficit, where
 * the rule carries one.
 */
export function withLessExpected(
  balance: Balance,
  { early, fromProtected }: { early: number; fromProtected: number },
): Balance {
  const { entitlement } = balance;
  const { carryOvers = [], uses, partUses } = entitlement;
  const index = carryOvers.findIndex(({ expected }) => expected);
  const expected = carryOvers[index];
  if (!expected || (early <= 0 && fromProtected <= 0)) return balance;
  const parts = (expected.parts ?? []).map((part) => ({ ...part }));
  const lastFirst = [...parts].reverse();
  const first = { days: expected.days };
  /** Takes `most` off `pots` in turn, and gives what none of them had. */
  const beyond = (most: number, pots: readonly { days: number }[]) =>
    pots.reduce(
      (remaining, pot) => {
        const cut = Math.min(Math.max(0, pot.days), remaining);
        pot.days -= cut;
        return remaining - cut;
      },
      Math.max(0, most),
    );
  const over =
    beyond(
      fromProtected,
      lastFirst.filter((part) => !part.passing && !isTierPart(part)),
    ) +
    beyond(early, [
      ...lastFirst.filter(({ passing }) => passing),
      first,
      ...lastFirst.filter(({ passing }) => !passing),
    ]);
  const deficit = expected.rule.deficitCarries ? over : 0;
  const days = first.days - deficit;
  const off = Math.max(0, early) + Math.max(0, fromProtected) - over + deficit;
  // What its own Time off uses comes off what's still there.
  const usedOf = (use: CarriedUse, of: number): CarriedUse => {
    const used = Math.max(0, Math.min(use.used, of));
    const unused = Math.max(0, of - used);
    return {
      ...use,
      used,
      unused,
      ...(use.protected && { protected: Math.min(use.protected, unused) }),
    };
  };
  const only = <T>(list: readonly T[], change: (its: T) => T) =>
    list.map((its, at) => (at === index ? change(its) : its));
  return {
    ...balance,
    left: balance.left - off,
    entitlement: {
      ...entitlement,
      days: entitlement.days - off,
      carryOvers: only(carryOvers, (carryOver) => ({
        ...carryOver,
        days,
        ...(parts.length > 0 && { parts }),
      })),
      ...(uses && { uses: only(uses, (use) => usedOf(use, days)) }),
      ...(partUses && {
        partUses: only(partUses, (theirs) =>
          theirs.map((use, at) => usedOf(use, parts[at]!.days)),
        ),
      }),
    },
  };
}
