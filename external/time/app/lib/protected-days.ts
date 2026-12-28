/**
 * Protected days (ADR 0085): annual leave a Worker couldn't take because
 * of a protecting Type, kept beyond a Carry-over's cap, each part with its
 * own use-by date. How what's left fills a Carry-over. Pure and
 * client-safe.
 */
import type { StandingDay } from "./balances.ts";
import {
  type CarriedUse,
  carriedOf,
  carriedUseOf,
  type CarryOver,
  expiryDateOf,
  isKeptForGood,
  ownDaysLastTo,
  ordinaryUseByOf,
  type CarryOverPart,
} from "./carry-overs.ts";
import type { CutFrom, LeaveYearBounds } from "./leave-year.ts";
import { capAmount, type CarryOverRule, fillingOrderOf } from "./policies.ts";

/**
 * A part passing through from the Carry-over before, Protected or carried
 * by the ordinary rule, and its days unused.
 */
export interface PassingPart extends Pick<
  CarryOverPart,
  | "protectorTypeId"
  | "protectorName"
  | "carriedFrom"
  | "expiryMonths"
  | "useBy"
  | "remindedAt"
> {
  unused: number;
}

/** A protecting Type of the rule, with the Working days its Time off covered. */
export interface CoveringProtector {
  typeId: string;
  name: string;
  expiryMonths: number | null;
  covered: number;
  coveredInWeeks: number;
}

/** The longest expiry first, for good longest of all, then by Type. */
const longestFirst = (a: CoveringProtector, b: CoveringProtector) =>
  (b.expiryMonths ?? Infinity) - (a.expiryMonths ?? Infinity) ||
  (a.typeId < b.typeId ? -1 : a.typeId > b.typeId ? 1 : 0);

/** `a` before `b`, none (`null`) first. */
const ascending = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1;

/**
 * The latest use-by date first, for good latest of all, then the oldest
 * year first, then those carried by the ordinary rule, then by Type.
 */
const latestFirst = (a: PassingPart, b: PassingPart) =>
  a.useBy === b.useBy
    ? ascending(a.carriedFrom ?? null, b.carriedFrom ?? null) ||
      ascending(a.protectorTypeId, b.protectorTypeId)
    : a.useBy === null
      ? -1
      : b.useBy === null
        ? 1
        : a.useBy > b.useBy
          ? -1
          : 1;

/**
 * What `left`, a Leave year's Balance as it ended, fills a Carry-over
 * anchored on `anchor` with, by `rule`: the `passing` parts first, the latest
 * use-by date first, as many of each's unused days as are left, then a part for each of the rule's
 * `protectors`, the longest expiry first, as many as they covered and are
 * left, its use-by date from the anchor, then the rule's Tiers of what's
 * left after them, the longest-lasting first, each up to its cap (ADR
 * 0088): the first Tier's as `days`, a second's as a part of its own. A
 * deficit fills no part and carries by the ordinary rule; a Worker not
 * `employed` on the anchor day carries nothing at all. Every part is
 * there, keeping nothing where nothing's left for it.
 */
export function fillCarryOver({
  left,
  rule,
  anchor,
  employed,
  passing,
  protectors,
}: {
  left: number;
  rule: CarryOverRule;
  anchor: string;
  employed: boolean;
  passing: readonly PassingPart[];
  protectors: readonly CoveringProtector[];
}): { parts: CarryOverPart[]; days: number } {
  let remaining = employed ? Math.max(0, left) : 0;
  const take = (most: number) => {
    const kept = Math.max(0, Math.min(most, remaining));
    remaining -= kept;
    return kept;
  };
  const parts: CarryOverPart[] = [
    ...[...passing].sort(latestFirst).map(({ unused, ...part }) => ({
      protectorTypeId: part.protectorTypeId,
      protectorName: part.protectorName,
      carriedFrom: part.carriedFrom,
      passing: true,
      expiryMonths: part.expiryMonths,
      useBy: part.useBy,
      days: take(unused),
      remindedAt: part.remindedAt,
    })),
    ...[...protectors].sort(longestFirst).map((protector) => ({
      protectorTypeId: protector.typeId,
      protectorName: protector.name,
      passing: false,
      expiryMonths: protector.expiryMonths,
      useBy: expiryDateOf(anchor, protector.expiryMonths),
      covered: protector.covered,
      coveredInWeeks: protector.coveredInWeeks,
      days: take(protector.covered),
      remindedAt: null,
    })),
  ];
  // Then the Tiers, the longest-lasting first, each up to its cap (ADR
  // 0088): the first Tier's are the Carry-over's own days, a second's a
  // part of its own. A deficit carries by the rule, in the first.
  let days = 0;
  for (const tier of fillingOrderOf(rule)) {
    const kept = take(capAmount(tier.cap));
    if (tier.tier === 1) {
      days = employed && left < 0 ? carriedOf(left, rule) : kept;
      continue;
    }
    parts.push({
      protectorTypeId: null,
      protectorName: null,
      passing: false,
      expiryMonths: tier.expiryMonths,
      useBy: expiryDateOf(anchor, tier.expiryMonths),
      days: kept,
      remindedAt: null,
      tier: 2,
    });
  }
  return { parts, days };
}

/** What a Leave year's Standing days use of the Carry-overs into it. */
export interface YearUses {
  /** Of each Carry-over's days carried by the ordinary rule, in its order. */
  uses: CarriedUse[];
  /** Of each Carry-over's Protected days, a use for each part, in their order. */
  partUses: CarriedUse[][];
}

/** One pot of carried days the year's Standing days use, in turn. */
interface Pot {
  anchor: string;
  days: number;
  expiryDate: string | null;
  /** The first day of the Leave year its days were left in. */
  carriedFrom: string;
  /** Where it goes: an ordinary Carry-over's, or a part of one. */
  at: { carryOver: number; part?: number };
  /** Whether it's carried by the ordinary rule for good. */
  keptForGood: boolean;
}

/**
 * How the Standing `days` of one Type in the Leave year `bounds` use
 * `carryOvers` into it, on `today` (ADR 0085): soonest to lapse first,
 * so the days carried that expire by the year's end, each up to its
 * date, the soonest first (on the same day, the oldest year's first, an
 * ordinary Carry-over's before a part's of the same year); then the ordinary ones kept for good, as they always were;
 * then the year's `own` days; then the days carried that outlast the year,
 * ordinary (ADR 0088) or Protected, the soonest first (on the same
 * day as before), which lapse nothing in it. A cut-down year's own (`cutFrom`)
 * last until the end of the next (ADR 0106), so days carried that lapse
 * before those do go first too. Without
 * Protected days or ordinary days outlasting the year, each Carry-over's
 * use is `carriedUseOf`, as it always was.
 */
export function yearUsesOf({
  carryOvers,
  own,
  days,
  bounds,
  cutFrom,
  today,
}: {
  carryOvers: readonly CarryOver[];
  own: number;
  days: readonly { typeId: string; date: string; amount: number }[];
  bounds: LeaveYearBounds;
  cutFrom?: CutFrom | undefined;
  today: string;
}): YearUses {
  const outlastsYear = (carryOver: CarryOver) => {
    const expiryDate = ordinaryUseByOf(carryOver);
    return expiryDate !== null && expiryDate > bounds.end;
  };
  if (
    carryOvers.every(
      (carryOver) =>
        (carryOver.parts ?? []).length === 0 &&
        !(carryOver.days > 0 && outlastsYear(carryOver)),
    )
  ) {
    return {
      uses: carryOvers.map((carryOver) => carriedUseOf(carryOver, days, today)),
      partUses: carryOvers.map(() => []),
    };
  }
  const pots: Pot[] = [];
  carryOvers.forEach((carryOver, index) => {
    if (carryOver.days > 0) {
      pots.push({
        anchor: carryOver.anchor,
        days: carryOver.days,
        expiryDate: ordinaryUseByOf(carryOver),
        carriedFrom: carryOver.yearFirstDay,
        at: { carryOver: index },
        keptForGood: ordinaryUseByOf(carryOver) === null,
      });
    }
    (carryOver.parts ?? []).forEach((part, partIndex) =>
      pots.push({
        anchor: carryOver.anchor,
        days: part.days,
        expiryDate: part.useBy,
        carriedFrom: part.carriedFrom ?? carryOver.yearFirstDay,
        at: { carryOver: index, part: partIndex },
        keptForGood: isKeptForGood(part),
      }),
    );
  });
  const ownLastTo = ownDaysLastTo(bounds, cutFrom);
  const lapsesBeforeOwn = (pot: Pot) =>
    pot.expiryDate !== null && pot.expiryDate <= ownLastTo;
  const byDate = (a: Pot, b: Pot) =>
    (a.expiryDate ?? "9999-12-31") < (b.expiryDate ?? "9999-12-31")
      ? -1
      : (a.expiryDate ?? "9999-12-31") > (b.expiryDate ?? "9999-12-31")
        ? 1
        : ascending(a.carriedFrom, b.carriedFrom) ||
          (a.at.part === undefined ? 0 : 1) - (b.at.part === undefined ? 0 : 1);
  const lapsing = pots.filter(lapsesBeforeOwn).sort(byDate);
  const ordinary = pots.filter(({ keptForGood }) => keptForGood);
  const outlasting = pots
    .filter((pot) => !lapsesBeforeOwn(pot) && !pot.keptForGood)
    .sort(byDate);
  const standing = (from: string, to: string) =>
    days
      .filter(({ date }) => date >= from && date <= to)
      .reduce((total, { amount }) => total + amount, 0);
  const uses: CarriedUse[] = carryOvers.map(() => nothingUsed);
  const partUses: CarriedUse[][] = carryOvers.map(({ parts = [] }) =>
    parts.map(() => nothingUsed),
  );
  let allocated = 0;
  const use = (pot: Pot) => {
    // It lapses in the year, or outlasts it and lapses nothing in it.
    const lapses = pot.expiryDate !== null && pot.expiryDate <= bounds.end;
    const to = lapses ? pot.expiryDate! : bounds.end;
    const used = Math.min(
      pot.days,
      Math.max(0, standing(pot.anchor, to) - allocated),
    );
    allocated += used;
    const unused = pot.days - used;
    const expired = lapses && today > pot.expiryDate!;
    const carriedUse = {
      expiryDate: pot.expiryDate,
      used,
      unused,
      expired,
      lapse: expired ? unused : 0,
    };
    if (pot.at.part === undefined) uses[pot.at.carryOver] = carriedUse;
    else partUses[pot.at.carryOver]![pot.at.part] = carriedUse;
  };
  lapsing.forEach(use);
  ordinary.forEach(use);
  allocated += Math.min(
    Math.max(0, own),
    Math.max(0, standing(bounds.start, bounds.end) - allocated),
  );
  outlasting.forEach(use);
  return { uses, partUses };
}

/** The use of nothing carried. */
const nothingUsed: CarriedUse = {
  expiryDate: null,
  used: 0,
  unused: 0,
  expired: false,
  lapse: 0,
};

/**
 * The Working days that `rule`'s protecting Types covered in the Leave
 * year `bounds`, of the Standing `days` given, what its end would newly
 * protect at most (ADR 0085).
 */
export function coveredOf(
  rule: CarryOverRule,
  bounds: LeaveYearBounds,
  days: readonly StandingDay[],
) {
  const protectors = new Set(rule.protectedBy.map(({ typeId }) => typeId));
  let covered = 0;
  for (const day of days) {
    if (!protectors.has(day.typeId)) continue;
    if (day.date < bounds.start || day.date > bounds.end) continue;
    // In calendar days, one that isn't a Working day has no length.
    if (day.minutes === 0) continue;
    covered += day.amount;
  }
  return covered;
}
