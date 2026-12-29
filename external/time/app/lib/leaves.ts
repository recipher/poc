/**
 * What a request leaves of a Worker's Balances, a Leave year at a time, and
 * which pots of carried days it takes from (ADR 0073, ADR 0085). Pure and
 * client-safe.
 */
import { endless } from "./days.ts";
import { type Balance, moreThanEarned, type NoneYet } from "./balances.ts";
import { isKeptForGood, isTierPart, ownDaysLastTo } from "./carry-overs.ts";
import { carriedYearOf } from "./leave-year-names.ts";
import type { LeaveYearBounds } from "./leave-year.ts";
import type { LeaveYearUnit } from "./policies.ts";
import type { ReachedStep } from "./steps.ts";
import { dayInUnit } from "./units.ts";

/** What a request leaves of one Leave year's Balance. */
export interface Leaves {
  year: number;
  bounds: LeaveYearBounds;
  /** What its figures are in: its Balance's unit, days where not given. */
  unit?: LeaveYearUnit;
  /** The days it counts in that Leave year, in hours their minutes. */
  days: number;
  /** What the Balance comes to with them, below nothing when overdrawn. */
  left: number;
  /** How many of its days are more than was left, or 0. */
  more: number;
  /** The largest shortfall on any of the request's days in this Leave year. */
  beforeEarned?: { on: string; more: number };
  /**
   * Where the Type has unexpired carried days left in the Leave year, what
   * each pot goes from and to: carried days first, then this year's.
   */
  pots?: Pots;
  /**
   * Where its Allowance rests on a Step still to come: that Step, and
   * whether the year has only a part of what it gives.
   */
  stepToCome?: ReachedStep & { proRated: boolean };
  /** What's to come and when, where the Leave year gives nothing yet. */
  noneYet?: NoneYet;
}

/** What a request takes of one pot of a Balance, and what it goes from and to. */
export interface Pot {
  /** The request's days it takes. */
  days: number;
  /** What's left of it before the request. */
  from: number;
  /** What's left of it with the request, below nothing when overdrawn. */
  to: number;
}

/** A Carry-over's unexpired days as a pot a request takes from. */
export interface CarriedPot extends Pot {
  /** The last day they may be used, or none where they never expire. */
  expiryDate: string | null;
  /** Whether the request has days after `expiryDate`, which can't come from it. */
  afterExpiry: boolean;
  /** For a part of a Carry-over's Protected days, the Type that protected it. */
  protectedBy?: string;
  /** The Leave year its days were left in. */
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

/**
 * What a request of the Type `typeId`, counting `counted` days, leaves of
 * each Leave year's Balance it falls in, in date order: nothing for a
 * Type with no Balance, nor for a Leave year without one in `balances`.
 * With `awaiting`, the request is Requested already, so the Balances
 * count it: what it leaves is each Balance as it stands, as its card says
 * to the Approver deciding it.
 */
export function leavesOf(
  balances: readonly Balance[],
  typeId: string,
  counted: readonly { date: string; amount: number; minutes: number }[],
  { awaiting = false }: { awaiting?: boolean } = {},
): Leaves[] {
  const leaves: Leaves[] = [];
  for (const balance of balances) {
    if (balance.type.id !== typeId) continue;
    const { start, end } = balance.bounds;
    const { unit } = balance;
    // In hours, each day's minutes.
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
        if (more > (beforeEarned?.more ?? 0)) beforeEarned = { on: date, more };
      }
    }
    leaves.push({
      year: balance.year,
      bounds: balance.bounds,
      ...(unit !== "days" && { unit }),
      days,
      left,
      more: Math.min(days, Math.max(0, -left)),
      ...(beforeEarned && { beforeEarned }),
      ...(pots ? { pots } : {}),
      ...(balance.stepToCome && {
        stepToCome: {
          ...balance.stepToCome,
          proRated: balance.entitlement.proRated !== undefined,
        },
      }),
      ...(balance.noneYet && { noneYet: balance.noneYet }),
    });
  }
  return leaves.sort((a, b) => a.bounds.start.localeCompare(b.bounds.start));
}

/** A pot of carried days left unused, before a request takes from it. */
interface UnusedPot {
  anchor: string;
  unused: number;
  expiryDate: string | null;
  /** Whether it's a part of a Carry-over, rather than its ordinary days. */
  part: boolean;
  /** The first day of the Leave year its days were left in. */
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
    if (carryOver.days > 0 && use && !use.expired && use.unused > 0) {
      ordinary.push({
        anchor: carryOver.anchor,
        unused: use.unused,
        expiryDate: use.expiryDate,
        part: false,
        carriedFrom: carryOver.yearFirstDay,
        leftIn: carriedYearOf({}, carryOver),
      });
    }
    (carryOver.parts ?? []).forEach((part, partIndex) => {
      const partUse = partUses[index]?.[partIndex];
      if (!partUse || partUse.expired || partUse.unused <= 0) return;
      const carriedFrom = part.carriedFrom ?? carryOver.yearFirstDay;
      // A second Tier's days go as the first's do, by their date.
      (isTierPart(part) || isKeptForGood(part) ? ordinary : parts).push({
        anchor: carryOver.anchor,
        unused: partUse.unused,
        expiryDate: part.useBy,
        part: true,
        carriedFrom,
        ...(part.protectorName === null
          ? {}
          : { protectedBy: part.protectorName }),
        leftIn: carriedYearOf(part, carryOver),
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
      });
    }
  }
  // Beyond them all, it goes over this year's.
  days += rest;
  if (carried.length === 0 && outlasting.length === 0) return undefined;
  return {
    carried,
    thisYears: { days, from, to: from - days },
    ...(outlasting.length > 0 ? { outlasting } : {}),
  };
}
