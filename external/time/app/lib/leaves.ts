/**
 * What a request leaves of a Worker's Balances, a Leave year at a time, and
 * which pots of carried days it takes from (ADR 0073, ADR 0085). Pure and
 * client-safe.
 */
import { addDays, endless } from "./days.ts";
import { type Balance, moreThanEarned } from "./balances.ts";
import { isKeptForGood, isTierPart, ownDaysLastTo } from "./carry-overs.ts";
import {
  type Expected,
  expectedIn,
  withLessExpected,
} from "./expected-carry-over.ts";
import { carriedYearOf } from "./leave-year-names.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import type { LeaveYearUnit } from "./policies.ts";
import type { NoneYet } from "./none-yet.ts";
import {
  daysToProtect,
  keptOfEach,
  type ProtectedAt,
} from "./protected-days.ts";
import type { ReachedStep } from "./steps.ts";
import { dayInUnit } from "./units.ts";

export interface Leaves {
  year: number;
  bounds: LeaveYearBounds;
  unit?: LeaveYearUnit;
  /** The days it counts in that Leave year, in hours their minutes. */
  days: number;
  left: number;
  more: number;
  /**
   * More than will have been earned by a day of it, or, where what's earned can
   * be taken only from the next Leave year (ADR 0125), than can be taken by it.
   */
  beforeEarned?: { on: string; more: number; forNextYear?: true };
  pots?: Pots;
  stepToCome?: ReachedStep & { proRated: boolean };
  noneYet?: NoneYet;
  /** What of it is only expected to carry into the Leave year (ADR 0125). */
  expected?: Expected;
  /** The first day what the Leave year has can be known, so nothing is `more`. */
  notKnownUntil?: string;
}

export interface Pot {
  days: number;
  from: number;
  to: number;
}

export interface CarriedPot extends Pot {
  expiryDate: string | null;
  afterExpiry: boolean;
  /** Of its `to`, those the Leave year's end would keep as Protected days (ADR 0125). */
  protected?: number;
  /** The Leaving date, where they never lapse because of it (`keptOnLeaving`). */
  keptOnLeaving?: string;
  /** Whether it's only expected to carry over (ADR 0125). */
  expected?: true;
  protectedBy?: string;
  leftIn: LeaveYearBounds;
}

/**
 * What a request takes of each pot of a Leave year's Balance, in the order
 * it uses them (ADR 0085): carried days, Protected days that lapse in the
 * year among them, soonest first; this year's; then Protected days that
 * outlast the year, where it takes any.
 */
export interface Pots {
  carried: CarriedPot[];
  thisYears: Pot;
  outlasting?: CarriedPot[];
}

export function leavesOf(
  balances: readonly Balance[],
  typeId: string,
  counted: readonly { date: string; amount: number; minutes: number }[],
  { awaiting = false }: { awaiting?: boolean } = {},
): Leaves[] {
  const leaves: Leaves[] = [];
  for (const given of balances) {
    if (given.type.id !== typeId) continue;
    // Once it's asked for, the Balance already counts what it uses early.
    const balance = awaiting
      ? given
      : withLessExpected(given, takenBefore(given, balances, counted));
    const { start, end } = balance.bounds;
    const { unit } = balance;
    const inUnit = counted
      .filter(({ date }) => date >= start && date <= end)
      .map(dayInUnit(unit));
    const days = inUnit.reduce((total, { amount }) => total + amount, 0);
    if (days === 0) continue;
    const left = awaiting ? balance.left : balance.left - days;
    const pots = awaiting ? undefined : potsOf(balance, inUnit);
    let beforeEarned: Leaves["beforeEarned"];
    if (balance.standing) {
      const withRequest = awaiting
        ? balance.standing
        : [...balance.standing, ...inUnit];
      for (const { date } of inUnit) {
        const more = moreThanEarned(balance, withRequest, date);
        if (more > (beforeEarned?.more ?? 0)) {
          beforeEarned = {
            on: date,
            more,
            ...(balance.forNextYear && { forNextYear: true }),
          };
        }
      }
    }
    const expected = expectedIn(balance.entitlement);
    // What a leaver has earned is theirs by the end, though not yet left.
    const over = -(
      left + (balance.forNextYear?.onLeaving ? balance.forNextYear.days : 0)
    );
    leaves.push({
      year: balance.year,
      bounds: balance.bounds,
      ...(unit !== "days" && { unit }),
      days,
      left,
      more: balance.notKnownUntil ? 0 : Math.min(days, Math.max(0, over)),
      ...(beforeEarned && { beforeEarned }),
      ...(pots ? { pots } : {}),
      ...(balance.stepToCome && {
        stepToCome: {
          ...balance.stepToCome,
          proRated: balance.entitlement.proRated !== undefined,
        },
      }),
      ...(balance.noneYet && { noneYet: balance.noneYet }),
      ...(expected && { expected }),
      ...(balance.notKnownUntil && { notKnownUntil: balance.notKnownUntil }),
    });
  }
  return leaves.sort((a, b) => a.bounds.start.localeCompare(b.bounds.start));
}

/**
 * What a request not yet counted, of `counted` days, takes off what the Leave
 * year before `balance`'s is expected to carry into it: its days in that one
 * (`early`), but those that use carried days which would have lapsed as it
 * ends, and apart, how many fewer it would keep as Protected days
 * (`fromProtected`). Using some leaves more of what its protecting Time off
 * covered for the rest, which then don't pass on with their own date: those
 * are `early` instead.
 */
function takenBefore(
  { type, bounds, entitlement }: Balance,
  balances: readonly Balance[],
  counted: Parameters<typeof leavesOf>[2],
) {
  const nothing = { early: 0, fromProtected: 0 };
  if (!expectedIn(entitlement)) return nothing;
  const before = balances.find(
    (other) =>
      other.type.id === type.id &&
      addDays(other.bounds.end, 1) === bounds.start,
  );
  if (!before) return nothing;
  const { start, end } = before.bounds;
  const inUnit = counted
    .filter(({ date }) => date >= start && date <= end)
    .map(dayInUnit(before.unit));
  const { carried = [], outlasting = [] } = potsOf(before, inUnit) ?? {};
  const usedOf = (pots: readonly CarriedPot[]) =>
    pots.reduce((sum, { days }) => sum + days, 0);
  const lapsing = carried.filter(
    ({ expiryDate }) => expiryDate !== null && expiryDate <= end,
  );
  const toProtect = daysToProtect(before.entitlement, before);
  const usedBy = new Map<string, number>();
  for (const { expiryDate, protectedBy, days } of [...carried, ...outlasting]) {
    if (expiryDate === null || protectedBy !== undefined) continue;
    usedBy.set(expiryDate, (usedBy.get(expiryDate) ?? 0) + days);
  }
  const unused = toProtect.map((its) => {
    const used = Math.min(its.days, usedBy.get(its.useBy) ?? 0);
    usedBy.set(its.useBy, (usedBy.get(its.useBy) ?? 0) - used);
    return { ...its, days: its.days - used };
  });
  /** How many of `days` its end would keep, in all and of those lapsing with it. */
  const keptOf = (days: typeof toProtect) => {
    const kept = keptOfEach(days, before.entitlement.protecting, before.bounds);
    const sumOf = (of: (useBy: string) => boolean) =>
      kept.reduce(
        (sum, amount, at) => (of(days[at]!.useBy) ? sum + amount : sum),
        0,
      );
    return { all: sumOf(() => true), lapsing: sumOf((useBy) => useBy === end) };
  };
  const was = keptOf(toProtect);
  const now = keptOf(unused);
  const fromProtected = was.all - now.all;
  return {
    early:
      inUnit.reduce((sum, { amount }) => sum + amount, 0) -
      usedOf(lapsing) +
      (was.lapsing - now.lapsing) -
      fromProtected,
    fromProtected,
  };
}

interface UnusedPot {
  /** Which of the Entitlement's uses it's the unused days of. */
  at: ProtectedAt;
  expected?: true;
  anchor: string;
  unused: number;
  expiryDate: string | null;
  keptOnLeaving?: string;
  part: boolean;
  carriedFrom: string;
  protectedBy?: string;
  leftIn: LeaveYearBounds;
}

/**
 * The unused pots of `entitlement`'s carried days, in the order Standing
 * Time off uses them (ADR 0085, 0088): the days carried by the ordinary
 * rule and the parts that lapse by the year's end (`bounds`), soonest
 * first where there are parts, with ordinary days kept for good; then the
 * days carried that outlast it, ordinary or parts, soonest first. On the
 * same day, the oldest year's first, then a Carry-over's ordinary days
 * before its parts. In a cut-down year, "by the year's end" is by when its
 * own days lapse (`ownDaysLastTo`). None expired, used up or carried as a
 * deficit.
 */
function unusedPotsOf({
  entitlement: { carryOvers = [], uses = [], partUses = [] },
  bounds,
  cutFrom,
}: Balance) {
  const ordinary: UnusedPot[] = [];
  const parts: UnusedPot[] = [];
  carryOvers.forEach((carryOver, index) => {
    const use = uses[index];
    const expected = carryOver.expected && { expected: carryOver.expected };
    if (carryOver.days > 0 && use && !use.expired && use.unused > 0) {
      ordinary.push({
        at: { carryOver: index },
        anchor: carryOver.anchor,
        unused: use.unused,
        expiryDate: use.expiryDate,
        ...(use.keptOnLeaving && { keptOnLeaving: use.keptOnLeaving }),
        part: false,
        carriedFrom: carryOver.yearFirstDay,
        leftIn: carriedYearOf({}, carryOver),
        ...expected,
      });
    }
    (carryOver.parts ?? []).forEach((part, partIndex) => {
      const partUse = partUses[index]?.[partIndex];
      if (!partUse || partUse.expired || partUse.unused <= 0) return;
      const carriedFrom = part.carriedFrom ?? carryOver.yearFirstDay;
      // A second Tier's days go as the first's do, by their date.
      (isTierPart(part) || isKeptForGood(part) ? ordinary : parts).push({
        at: { carryOver: index, part: partIndex },
        anchor: carryOver.anchor,
        unused: partUse.unused,
        expiryDate: part.useBy,
        ...(partUse.keptOnLeaving && { keptOnLeaving: partUse.keptOnLeaving }),
        part: true,
        carriedFrom,
        ...(part.protectorName === null
          ? {}
          : { protectedBy: part.protectorName }),
        leftIn: carriedYearOf(part, carryOver),
        ...expected,
      });
    });
  });
  const ownLastTo = ownDaysLastTo(bounds, cutFrom);
  const lapsesInYear = ({ expiryDate }: UnusedPot) =>
    expiryDate !== null && expiryDate <= ownLastTo;
  const outlastsYear = ({ expiryDate }: UnusedPot) =>
    expiryDate !== null && expiryDate > ownLastTo;
  const usedFirst = ordinary.filter((pot) => !outlastsYear(pot));
  const soonest = (a: UnusedPot, b: UnusedPot) =>
    (a.expiryDate ?? endless) < (b.expiryDate ?? endless)
      ? -1
      : (a.expiryDate ?? endless) > (b.expiryDate ?? endless)
        ? 1
        : a.carriedFrom < b.carriedFrom
          ? -1
          : a.carriedFrom > b.carriedFrom
            ? 1
            : Number(a.part) - Number(b.part);
  // Without Protected days, the order they were carried in, as always.
  const carried =
    parts.length === 0
      ? usedFirst
      : [...usedFirst, ...parts.filter(lapsesInYear)].sort((a, b) =>
          lapsesInYear(a) === lapsesInYear(b)
            ? soonest(a, b)
            : lapsesInYear(a)
              ? -1
              : 1,
        );
  return {
    carried,
    outlasting: [
      ...ordinary.filter(outlastsYear),
      ...parts.filter((pot) => !lapsesInYear(pot)),
    ].sort(soonest),
  };
}

/**
 * `carried`, the pots a request takes from, in the order of `unused`, each with
 * how many of the days it leaves there the Leave year's end would keep as
 * Protected days (ADR 0125): worked out again with the request, which leaves
 * fewer to protect.
 */
function withProtectedAfter(
  carried: readonly CarriedPot[],
  unused: readonly UnusedPot[],
  { entitlement, bounds, cutFrom }: Balance,
): CarriedPot[] {
  const potAt = ({ carryOver, part }: ProtectedAt) =>
    unused.findIndex(
      ({ at }) => at.carryOver === carryOver && at.part === part,
    );
  // Those that outlast the year are in no pot of `carried`, and come after
  // all that are, so what a request takes of them changes nothing here.
  const toProtect = daysToProtect(entitlement, { bounds, cutFrom }).flatMap(
    ({ useBy, at }) => {
      const pot = potAt(at);
      return pot < 0 ? [] : [{ useBy, days: carried[pot]!.to, pot }];
    },
  );
  const kept = keptOfEach(toProtect, entitlement.protecting, bounds);
  return carried.map((its, index) => {
    const keeps = kept[toProtect.findIndex(({ pot }) => pot === index)] ?? 0;
    return keeps > 0 ? { ...its, protected: keeps } : its;
  });
}

/**
 * What a request not yet counted, of `counted` days, takes of each pot of
 * `balance` (ADR 0073, 0085): of each pot of carried days unexpired and
 * unused, soonest to lapse first, its days from the anchor to the expiry
 * date; then the rest of this year's own; then, once that's used up, of
 * each part of the Protected days that outlast the year. None where the
 * Balance has no unexpired carried days left, nor Protected days it takes.
 */
function potsOf(
  balance: Balance,
  counted: readonly { date: string; amount: number }[],
): Pots | undefined {
  const { start, end } = balance.bounds;
  const unused = unusedPotsOf(balance);
  const inYear = counted.filter(({ date }) => date >= start && date <= end);
  const carried: CarriedPot[] = [];
  let unusedBefore = 0;
  let fromCarried = 0;
  for (const pot of unused.carried) {
    const { expiryDate } = pot;
    const inWindow = inYear
      .filter(
        ({ date }) =>
          date >= pot.anchor && (expiryDate === null || date <= expiryDate),
      )
      .reduce((total, { amount }) => total + amount, 0);
    // Carried days are used in order: what an earlier pot took is gone.
    const days = Math.min(pot.unused, Math.max(0, inWindow - fromCarried));
    unusedBefore += pot.unused;
    fromCarried += days;
    carried.push({
      days,
      from: pot.unused,
      to: pot.unused - days,
      expiryDate,
      afterExpiry:
        expiryDate !== null && inYear.some(({ date }) => date > expiryDate),
      ...(pot.protectedBy === undefined
        ? {}
        : { protectedBy: pot.protectedBy }),
      leftIn: pot.leftIn,
      ...(pot.keptOnLeaving && { keptOnLeaving: pot.keptOnLeaving }),
      ...(pot.expected && { expected: pot.expected }),
    });
  }
  const total = inYear.reduce((sum, { amount }) => sum + amount, 0);
  const outlastingUnused = unused.outlasting.reduce(
    (sum, pot) => sum + pot.unused,
    0,
  );
  // What's left of the Balance less its unexpired carried days is this
  // year's own: the carried days lapsed are already off it.
  const from = balance.left - unusedBefore - outlastingUnused;
  let rest = total - fromCarried;
  let days = Math.min(rest, Math.max(0, from));
  rest -= days;
  const outlasting: CarriedPot[] = [];
  for (const pot of unused.outlasting) {
    const taken = Math.min(pot.unused, rest);
    rest -= taken;
    if (taken > 0) {
      outlasting.push({
        days: taken,
        from: pot.unused,
        to: pot.unused - taken,
        expiryDate: pot.expiryDate,
        afterExpiry: false,
        ...(pot.protectedBy === undefined
          ? {}
          : { protectedBy: pot.protectedBy }),
        leftIn: pot.leftIn,
        ...(pot.keptOnLeaving && { keptOnLeaving: pot.keptOnLeaving }),
        ...(pot.expected && { expected: pot.expected }),
      });
    }
  }
  // Beyond them all, it goes over this year's.
  days += rest;
  if (carried.length === 0 && outlasting.length === 0) return undefined;
  return {
    carried: withProtectedAfter(carried, unused.carried, balance),
    thisYears: { days, from, to: from - days },
    ...(outlasting.length > 0 ? { outlasting } : {}),
  };
}
