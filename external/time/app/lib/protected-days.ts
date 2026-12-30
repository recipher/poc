/**
 * Protected days (ADR 0085): annual leave a Worker couldn't take because
 * of a protecting Type, kept beyond a Carry-over's cap, each part with its
 * own use-by date. How what's left fills a Carry-over. Pure and
 * client-safe.
 */
import type { PausingTimeOff } from "./accrual.ts";
import type { Entitlement, StandingDay } from "./balances.ts";
import {
  type CarriedUse,
  carriedOf,
  carriedUse,
  carriedUseOf,
  type CarryOver,
  expiryDateOf,
  forecastFilledOf,
  isKeptForGood,
  ownDaysLastTo,
  extendedToOf,
  ordinaryUseByOf,
  type CarryOverPart,
  type ProtectedAtEnd,
  toLapse,
  useByAfter,
  useByBeforeExtension,
  useByField,
  tierUseByAfter,
} from "./carry-overs.ts";
import type {
  CutFrom,
  LeaveYearBounds,
  LeaveYearEnding,
} from "./leave-year.ts";
import { type AmountUnit } from "./average-working-day.ts";
import { dayCountOf, type DayCount, leftOut } from "./day-counts.ts";
import { addDays, dayNumber, endless, isoOf } from "./days.ts";
import {
  capAmount,
  type CarryOverRule,
  type Counting,
  fillingOrderOf,
  type LeaveYearUnit,
} from "./policies.ts";
import { proRatedRule } from "./pro-rated-rule.ts";
import { countsEveryDay, roundedUpIn } from "./unit-facts.ts";
import type { WorkingCalendar } from "./working-days.ts";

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
  /** As {@link DaysToProtect} has it. */
  extendedTo?: string;
}

/** A protecting Type of the rule, with what its Time off covered, in the protected Type's unit. */
export interface CoveringProtector {
  typeId: string;
  name: string;
  expiryMonths: number | null;
  covered: number;
  coveredInWeeks: number;
  /**
   * Where an Administrator has extended the days it kept already, in the
   * Carry-over being fixed again: the date they extended them to.
   */
  extendedTo?: string;
}

/** The longest expiry first, for good longest of all, then by Type. */
const longestFirst = (a: Keeper, b: Keeper) =>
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

/** Days carried that a Leave year's end may keep as Protected days, and the date they'd lapse on. */
export interface DaysToProtect {
  useBy: string;
  /**
   * Where an Administrator has extended `useBy` since that end, in the
   * Carry-over they passed into: the date they extended it to.
   */
  extendedTo?: string;
  days: number;
}

/** The part of `fixed`, the Carry-over out of a Leave year, that `days` which outlast it passed into. */
const passedInto = (
  fixed: Pick<CarryOver, "parts">,
  days: Pick<CarryOverPart, "protectorTypeId" | "carriedFrom" | "useBy">,
) =>
  fixed.parts?.find(
    (part) =>
      part.passing &&
      part.protectorTypeId === days.protectorTypeId &&
      part.carriedFrom === days.carriedFrom &&
      useByBeforeExtension(part) === days.useBy,
  );

/** What a protecting Type keeps days by: as many as it covered, each for its own expiry. */
export type Keeper = Pick<
  CoveringProtector,
  "typeId" | "expiryMonths" | "covered" | "extendedTo"
>;

/**
 * How many of each of `toProtect`, days carried that would lapse otherwise,
 * each of `keepers` keeps as a Leave year ends, to the date `useByOf` its
 * expiry gives (ADR 0125): as many as its Time off covered, in the order given,
 * so the soonest to lapse and the longest expiry first (`longestFirst`). It
 * keeps none that last as long already as it would keep them, by the dates
 * either was extended to, which leaves what it covered to the others. What
 * fixes a Carry-over, what expects one and what a Balance says of them all go
 * by this.
 */
function sharedOut(
  toProtect: readonly DaysToProtect[],
  keepers: readonly Keeper[],
  useByOf: (expiryMonths: number | null) => string | null,
): number[][] {
  const free = keepers.map(({ covered }) => covered);
  return toProtect.map(({ useBy, extendedTo: lastTo = useBy, days }) => {
    let unprotected = days;
    return keepers.map(({ expiryMonths, extendedTo }, at) => {
      const keptTo = extendedTo ?? useByOf(expiryMonths);
      if (keptTo !== null && keptTo <= lastTo) return 0;
      const kept = Math.min(unprotected, free[at]!);
      free[at]! -= kept;
      unprotected -= kept;
      return kept;
    });
  });
}

const sum = (amounts: readonly number[]) =>
  amounts.reduce((total, amount) => total + amount, 0);

/** How many days `keepers` keep of each of `toProtect` as `leaveYear` ends. */
export const keptOfEach = (
  toProtect: readonly DaysToProtect[],
  keepers: readonly Keeper[] = [],
  leaveYear: LeaveYearEnding,
) =>
  sharedOut(toProtect, [...keepers].sort(longestFirst), (expiryMonths) =>
    useByAfter(leaveYear, expiryMonths),
  ).map(sum);

/**
 * The last day of the Leave year after `leaveYear`, before which days carried
 * lapse partway through it, so that this one's end may keep them (ADR 0125).
 * None for a cut-down one, which keeps only what lapses with it.
 */
const partwayBeforeOf = (leaveYear: LeaveYearEnding) =>
  leaveYear.cutFrom ? undefined : useByAfter(leaveYear, 12)!;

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
 *
 * Where what the year earned can be taken only from the next (ADR 0125), the
 * protecting Types keep days carried into it instead (`protects`), as many in
 * all as they covered. First those its end would lapse, `lapsing` of them,
 * already off `left`: what they keep is put back in what was left, which it
 * gives as `left`. Then, of what passes, those to use by a date earlier than
 * `partwayBefore`, the soonest first, which move from their part to the
 * protecting Type's. Where the anchor is 28 February only because that year has
 * no 29th (`shortFebruary`), its use-by dates go by that (`expiryDateOf`).
 */
export function fillCarryOver({
  left: leftWithout,
  rule,
  anchor,
  shortFebruary,
  employed,
  passing,
  protectors,
  protects,
}: {
  left: number;
  rule: CarryOverRule;
  anchor: string;
  shortFebruary?: boolean | undefined;
  employed: boolean;
  passing: readonly PassingPart[];
  protectors: readonly CoveringProtector[];
  protects?:
    { lapsing: number; partwayBefore?: string | undefined } | undefined;
}): { left: number; parts: CarryOverPart[]; days: number } {
  const keepers = [...protectors].sort(longestFirst);
  const useByOf = (expiryMonths: number | null) =>
    expiryDateOf(anchor, expiryMonths, shortFebruary);
  const lastDay = addDays(anchor, -1);
  const mostOfEach = protects
    ? sharedOut(
        [{ useBy: lastDay, days: employed ? protects.lapsing : 0 }],
        keepers,
        useByOf,
      )[0]!
    : keepers.map(({ covered }) => covered);
  const left = leftWithout + (protects ? sum(mostOfEach) : 0);
  let remaining = employed ? Math.max(0, left) : 0;
  const take = (most: number) => {
    const kept = Math.max(0, Math.min(most, remaining));
    remaining -= kept;
    return kept;
  };
  const passed = new Map(
    [...passing].sort(latestFirst).map((part) => [part, take(part.unused)]),
  );
  const kept = mostOfEach.map(take);
  // Out of what passes, and into the Protected days: the total's the same.
  const partway = [...passing]
    .flatMap((part) =>
      protects && lapsesPartway(part, protects.partwayBefore)
        ? [
            {
              part,
              useBy: part.useBy,
              ...(part.extendedTo && { extendedTo: part.extendedTo }),
              days: passed.get(part)!,
            },
          ]
        : [],
    )
    .sort(soonestFirst);
  sharedOut(
    partway,
    keepers.map((keeper, at) => ({
      ...keeper,
      covered: keeper.covered - kept[at]!,
    })),
    useByOf,
  ).forEach((ofEach, index) => {
    const { part, days } = partway[index]!;
    passed.set(part, days - sum(ofEach));
    ofEach.forEach((amount, at) => (kept[at]! += amount));
  });
  const parts: CarryOverPart[] = [
    ...[...passed].map(([part, days]) => ({
      protectorTypeId: part.protectorTypeId,
      protectorName: part.protectorName,
      carriedFrom: part.carriedFrom,
      passing: true,
      expiryMonths: part.expiryMonths,
      useBy: part.useBy,
      days,
      remindedAt: part.remindedAt,
    })),
    ...keepers.map((protector, at) => ({
      protectorTypeId: protector.typeId,
      protectorName: protector.name,
      passing: false,
      expiryMonths: protector.expiryMonths,
      useBy: useByOf(protector.expiryMonths),
      covered: protector.covered,
      coveredInWeeks: protector.coveredInWeeks,
      days: kept[at]!,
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
      useBy: useByOf(tier.expiryMonths),
      days: kept,
      remindedAt: null,
      tier: 2,
    });
  }
  return { left, parts, days };
}

/**
 * `passing` with those one part would hold, of the same days to use by the same
 * date, as one: two Tiers' are, where an extension or a corrected date brings
 * them to it. Reminded of only where all of them were.
 */
function asOneEach(passing: readonly PassingPart[]): PassingPart[] {
  const parts = new Map<string, PassingPart>();
  for (const part of passing) {
    const key = [part.protectorTypeId, part.carriedFrom, part.useBy].join(" ");
    const same = parts.get(key);
    parts.set(
      key,
      same
        ? {
            ...same,
            unused: same.unused + part.unused,
            remindedAt: same.remindedAt && part.remindedAt,
          }
        : part,
    );
  }
  return [...parts.values()];
}

/**
 * The Carry-over that the end of a Leave year fills out of `entitlement`, what
 * it closes with, by `rule`, its caps pro-rated as the year's Allowance was
 * (`proRated`): the one way it's worked out, whether made, fixed again or only
 * expected (`fillCarryOver`). `left` is that less the year's Standing Time off,
 * and `was` the Carry-over being fixed again, with its extensions and the
 * use-by dates it would have now.
 */
export function carryOverAtEnd({
  entitlement,
  leaveYear,
  left,
  rule,
  unit,
  capsProRatedPartYear,
  employed = true,
  protectors,
  takenNextYear,
  was,
}: {
  entitlement: Entitlement;
  leaveYear: LeaveYearEnding;
  left: number;
  rule: CarryOverRule;
  unit: LeaveYearUnit;
  capsProRatedPartYear?: boolean;
  employed?: boolean;
  protectors: readonly CoveringProtector[];
  takenNextYear: boolean | undefined;
  was?: Pick<CarryOver, "parts">;
}) {
  const { bounds } = leaveYear;
  const anchor = addDays(bounds.end, 1);
  const proRated = proRatedRule(rule, entitlement, unit, capsProRatedPartYear);
  const keptAlready = ({ typeId, expiryMonths }: CoveringProtector) =>
    was?.parts?.find(
      (part) =>
        !part.passing &&
        part.protectorTypeId === typeId &&
        useByBeforeExtension(part) === useByAfter(leaveYear, expiryMonths),
    );
  return {
    anchor,
    proRated,
    ...useByField(
      tierUseByAfter(leaveYear, rule.tiers[0].expiryMonths),
      anchor,
      rule.tiers[0].expiryMonths,
    ),
    ...fillCarryOver({
      left,
      rule: proRated,
      anchor,
      shortFebruary: leaveYear.shortFebruary,
      employed,
      passing: asOneEach(
        passingOf(entitlement.carryOvers ?? [], entitlement, leaveYear),
      ).map((part) => ({
        ...part,
        ...extendedToOf(was && passedInto(was, part)),
      })),
      protectors: protectors.map((protector) => ({
        ...protector,
        ...extendedToOf(keptAlready(protector)),
      })),
      protects: takenNextYear
        ? {
            lapsing: lapsingToProtect(entitlement, bounds),
            partwayBefore: partwayBeforeOf(leaveYear),
          }
        : undefined,
    }),
  };
}

/**
 * Whether days carried that expire on `expiryDate`, `isProtected` already or
 * not, lapse as the Leave year `bounds` ends, so that its protecting Types may
 * keep them (ADR 0125).
 */
export const lapsesAtEnd = (
  expiryDate: string | null,
  isProtected: boolean,
  { end }: LeaveYearBounds,
) => expiryDate === end && !isProtected;

/** The soonest to lapse first, in the order given on the same day. */
const soonestFirst = (a: DaysToProtect, b: DaysToProtect) =>
  a.useBy < b.useBy ? -1 : a.useBy > b.useBy ? 1 : 0;

/**
 * Whether `part`, of days that outlast a Leave year, lapses earlier than
 * `partwayBefore`, the next one's last day, so that the first's end is the last
 * to keep it (ADR 0125): never one already Protected.
 */
const lapsesPartway = <
  T extends Pick<CarryOverPart, "protectorTypeId" | "useBy">,
>(
  part: T,
  partwayBefore: string | undefined,
): part is T & { useBy: string } =>
  partwayBefore !== undefined &&
  part.protectorTypeId === null &&
  part.useBy !== null &&
  part.useBy < partwayBefore;

const isProtectedPart = (part: CarryOverPart | undefined) =>
  (part?.protectorTypeId ?? null) !== null;

/** Which of an Entitlement's uses: a Carry-over's own days', or a part's. */
export interface UseAt {
  carryOver: number;
  part?: number;
}

export const isSameUse = (a: UseAt, b: UseAt) =>
  a.carryOver === b.carryOver && a.part === b.part;

/**
 * The days carried into `leaveYear` unused that its protecting Types may keep
 * as it ends, where what it earns can be taken only from the next (ADR 0125):
 * those that lapse with it, then those that lapse partway through the next, the
 * soonest first, but never those already Protected.
 */
export function daysToProtect(
  { carryOvers = [], uses = [], partUses = [] }: Entitlement,
  leaveYear: LeaveYearEnding,
): (DaysToProtect & { at: UseAt; carriedFrom: string })[] {
  const { bounds } = leaveYear;
  const partwayBefore = partwayBeforeOf(leaveYear);
  const ofUse = (
    use: CarriedUse | undefined,
    at: UseAt,
    part?: CarryOverPart,
  ) => {
    const { yearFirstDay } = carryOvers[at.carryOver]!;
    if (!use || use.expiryDate === null || use.unused <= 0) return [];
    const { expiryDate: useBy, unused: days } = use;
    const protectorTypeId = part?.protectorTypeId ?? null;
    return lapsesAtEnd(useBy, isProtectedPart(part), bounds) ||
      (useBy > bounds.end &&
        lapsesPartway({ protectorTypeId, useBy }, partwayBefore))
      ? [{ useBy, days, at, carriedFrom: part?.carriedFrom ?? yearFirstDay }]
      : [];
  };
  return [
    ...uses.flatMap((use, carryOver) => ofUse(use, { carryOver })),
    ...partUses.flatMap((theirs, carryOver) =>
      theirs.flatMap((use, part) =>
        ofUse(use, { carryOver, part }, carryOvers[carryOver]?.parts?.[part]),
      ),
    ),
  ].sort(soonestFirst);
}

/** How many of `daysToProtect` lapse as the Leave year `bounds` ends. */
export const lapsingToProtect = (
  entitlement: Entitlement,
  bounds: LeaveYearBounds,
): number =>
  sum(
    daysToProtect(entitlement, { bounds })
      .filter(({ useBy }) => useBy === bounds.end)
      .map(({ days }) => days),
  );

/**
 * The parts of `carryOvers`, which count in the Leave year `bounds`, that
 * outlast it, with how many of their days Standing Time off left unused
 * (`uses` and `partUses`, in their order): what passes into the Carry-over
 * out of the year, but for those it's said to keep as Protected days
 * (`withProtectedAtEnd`), which don't. Each Carry-over's days carried by the
 * ordinary rule
 * that outlast the year pass as a part with no protecting Type (ADR
 * 0088), as does a second Tier's part; those kept for good stay in
 * what's left, carried by the rule, but out of a cut-down year
 * (`cutFrom`), whose rule would end them with the next, they pass too, so
 * that they're still kept for good (ADR 0106).
 */
export function passingOf(
  carryOvers: readonly CarryOver[],
  { uses, partUses }: Pick<Entitlement, "uses" | "partUses">,
  { bounds, cutFrom }: LeaveYearEnding,
): PassingPart[] {
  const passingUse = (use: CarriedUse | undefined) =>
    use && use.unused - (use.protected ?? 0);
  return carryOvers.flatMap((carryOver, index) => {
    const useBy = ordinaryUseByOf(carryOver);
    const ordinary: PassingPart[] =
      carryOver.days > 0 &&
      (useBy === null ? cutFrom !== undefined : useBy > bounds.end)
        ? [
            {
              protectorTypeId: null,
              protectorName: null,
              carriedFrom: carryOver.yearFirstDay,
              expiryMonths: carryOver.rule.tiers[0].expiryMonths,
              useBy,
              remindedAt: carryOver.remindedAt ?? null,
              unused: passingUse(uses?.[index]) ?? carryOver.days,
            },
          ]
        : [];
    return [
      ...ordinary,
      ...(carryOver.parts ?? []).flatMap((part, partIndex) => {
        if (part.useBy !== null && part.useBy <= bounds.end) return [];
        // A second Tier's kept for good stay in what's left, as the
        // first's do.
        if (isKeptForGood(part) && !cutFrom) return [];
        const unused = passingUse(partUses?.[index]?.[partIndex]) ?? part.days;
        return [
          {
            protectorTypeId: part.protectorTypeId,
            protectorName: part.protectorName,
            carriedFrom: part.carriedFrom ?? carryOver.yearFirstDay,
            expiryMonths: part.expiryMonths,
            useBy: part.useBy,
            remindedAt: part.remindedAt,
            unused,
          },
        ];
      }),
    ];
  });
}

/**
 * `entitlement` of `leaveYear`, with those of the days carried into it which
 * its protecting Types keep as it ends (ADR 0125), of its `daysToProtect` as
 * many as each of `keepers` covered, said to be `protected` in its uses, and
 * off its Lapse once it has ended. Those that outlast it say when they are too
 * (`protectedAfter`), as on `today`. Once it has closed with `ended`, its
 * Carry-over, those are what that holds: of days that outlast it, none of the
 * ones that passed on, whatever extended them since.
 */
export function withProtectedAtEnd(
  entitlement: Entitlement,
  leaveYear: LeaveYearEnding,
  keepers: readonly Keeper[],
  today: string,
  ended?: Pick<CarryOver, "parts">,
): Entitlement {
  const { bounds } = leaveYear;
  const toProtect = daysToProtect(entitlement, leaveYear).map((some) => {
    if (!ended || some.useBy <= bounds.end) return some;
    const passed = passedInto(ended, { ...some, protectorTypeId: null });
    return { ...some, days: Math.max(0, some.days - (passed?.days ?? 0)) };
  });
  const kept = keptOfEach(toProtect, keepers, leaveYear);
  const protecting = keepers.filter(({ covered }) => covered > 0);
  let given = 0;
  const keeping = (
    use: CarriedUse,
    carryOver: number,
    part?: number,
  ): CarriedUse => {
    const index = toProtect.findIndex(({ at }) =>
      isSameUse(at, { carryOver, part }),
    );
    const keeps = kept[index] ?? 0;
    if (keeps <= 0) return use;
    if (toProtect[index]!.useBy > bounds.end) {
      return {
        ...use,
        protected: keeps,
        protectedAfter: { day: bounds.end, past: today > bounds.end },
      };
    }
    if (!use.expired) return { ...use, protected: keeps };
    given += keeps;
    return { ...use, protected: keeps, lapse: use.lapse - keeps };
  };
  const { uses, partUses } = entitlement;
  const keptUses = uses?.map((use, index) => keeping(use, index));
  const keptParts = partUses?.map((theirs, index) =>
    theirs.map((use, at) => keeping(use, index, at)),
  );
  return {
    ...entitlement,
    ...(protecting.length > 0 && { protecting }),
    days: entitlement.days + given,
    ...(entitlement.lapse !== undefined && {
      lapse: entitlement.lapse - given,
    }),
    ...(keptUses && { uses: keptUses }),
    ...(keptParts && { partUses: keptParts }),
  };
}

/**
 * How many of the days carried into the Leave year `bounds`, still in its
 * Balance, lapse as it ends, before it keeps any as Protected days.
 */
const lapsingByEnd = (
  { uses = [], partUses = [] }: Entitlement,
  { end }: LeaveYearBounds,
) =>
  sum(
    [...uses, ...partUses.flat()]
      .filter(
        ({ expired, expiryDate }) =>
          !expired && expiryDate !== null && expiryDate <= end,
      )
      .map(({ unused }) => unused),
  );

/**
 * The forecast of `leaveYear`'s end where what it earns can be taken only from
 * the next (ADR 0125), out of `entitlement`, before any of it is said to be
 * kept: what `carryOverAtEnd` would fill, of `left`, its Balance with what it
 * earns, and the rest a Lapse.
 */
export const forecastTakenNextYear = (
  entitlement: Entitlement,
  leaveYear: LeaveYearEnding,
  {
    left,
    ...by
  }: Pick<
    Parameters<typeof carryOverAtEnd>[0],
    "left" | "rule" | "unit" | "protectors"
  >,
) =>
  forecastFilledOf(
    left,
    carryOverAtEnd({
      ...by,
      entitlement,
      leaveYear,
      left: left - lapsingByEnd(entitlement, leaveYear.bounds),
      takenNextYear: true,
    }),
    leaveYear,
  );

/**
 * What the Leave year `bounds`' end does to the days carried into it and those
 * its protecting Types `covered`, for its forecast, where its leave is taken as
 * it's earned: otherwise `carryOverAtEnd` says it all.
 */
export function protectedAtEndOf(
  { carryOvers = [], uses, partUses }: Entitlement,
  { bounds, cutFrom }: LeaveYearEnding,
  covered = 0,
): ProtectedAtEnd | undefined {
  // Days carried by the ordinary rule: those that outlast the year pass
  // through (ADR 0088), and out of a cut-down one the rest lapse uncapped.
  let carried = 0;
  let lapsing = 0;
  carryOvers.forEach(({ days }, index) => {
    const use = uses?.[index];
    if (days <= 0 || !use || use.expired) return;
    const { expiryDate, unused } = use;
    if (expiryDate !== null && expiryDate > bounds.end) {
      carried += unused;
    } else if (!cutFrom) return;
    else if (expiryDate === null) carried += unused;
    else lapsing += toLapse(use);
  });
  if (!partUses && covered === 0 && carried === 0 && lapsing === 0) {
    return undefined;
  }
  const atEnd = { lapsing, outlasting: 0, covered, carried };
  carryOvers.forEach(({ parts = [] }, index) =>
    parts.forEach((part, partIndex) => {
      const use = partUses?.[index]?.[partIndex];
      if (!use || use.expired) return;
      if (part.useBy !== null && part.useBy <= bounds.end) {
        atEnd.lapsing += toLapse(use);
      } else if (part.protectorTypeId === null) {
        // A second Tier's, or days carried passing through: carried, not
        // Protected (ADR 0088). Kept for good, it stays in what's left.
        if (part.useBy !== null || cutFrom) {
          atEnd.carried += use.unused;
        }
      } else {
        atEnd.outlasting += use.unused;
      }
    }),
  );
  const { carried: outlastingCarried, ...rest } = atEnd;
  return outlastingCarried > 0 ? { ...rest, carried: outlastingCarried } : rest;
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
  at: UseAt;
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
  leavingDate,
}: {
  carryOvers: readonly CarryOver[];
  own: number;
  days: readonly { typeId: string; date: string; amount: number }[];
  bounds: LeaveYearBounds;
  cutFrom?: CutFrom | undefined;
  today: string;
  /** The Worker's, by which days may never lapse: required, so that no caller leaves it out. */
  leavingDate: string | null | undefined;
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
      uses: carryOvers.map((carryOver) =>
        carriedUseOf(carryOver, days, today, leavingDate),
      ),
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
    (a.expiryDate ?? endless) < (b.expiryDate ?? endless)
      ? -1
      : (a.expiryDate ?? endless) > (b.expiryDate ?? endless)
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
    const potUse = carriedUse(
      { expiryDate: pot.expiryDate, used, unused: pot.days - used },
      // By the year's end at the latest, when one that outlasts it hasn't expired.
      lapses ? today : bounds.end,
      leavingDate,
    );
    if (pot.at.part === undefined) uses[pot.at.carryOver] = potUse;
    else partUses[pot.at.carryOver]![pot.at.part] = potUse;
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
function coveredOf(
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

/** Standing Time off by its dates, whatever its own days count: `lastDay` is `null` while Open. */
type CoveringTimeOff = Pick<
  PausingTimeOff,
  "typeId" | "firstDay" | "lastDay" | "startsAfternoon" | "endsMorning"
>;

/**
 * Which calendar days a protected Type counts: its Day count, every day where
 * missing, and the Worker's calendar, whose Holidays it may leave out.
 */
export interface DaysProtected {
  dayCount?: DayCount | undefined;
  calendar?: WorkingCalendar | undefined;
}

/**
 * The calendar days of `piece` in the Leave year `bounds` that the protected
 * Type counts, a Half day at either end half of one, and of Open Absence
 * those to `openTo`.
 */
function calendarDaysOf(
  { firstDay, lastDay, startsAfternoon, endsMorning }: CoveringTimeOff,
  bounds: LeaveYearBounds,
  openTo: string,
  { dayCount, calendar }: DaysProtected,
) {
  const last = lastDay ?? openTo;
  const from = firstDay > bounds.start ? firstDay : bounds.start;
  const to = last < bounds.end ? last : bounds.end;
  if (to < from) return 0;
  const counts = (date: string) =>
    !dayCount || !calendar || !leftOut(dayCount, calendar, date);
  let left = 0;
  if (dayCount && dayCount.days !== "every") {
    for (let day = dayNumber(from); day <= dayNumber(to); day++) {
      if (!counts(isoOf(day))) left += 1;
    }
  }
  return (
    dayNumber(to) -
    dayNumber(from) +
    1 -
    left -
    (startsAfternoon && from === firstDay && counts(from) ? 0.5 : 0) -
    (endsMorning && to === lastDay && counts(to) ? 0.5 : 0)
  );
}

/**
 * The calendar days that the Type with `typeId` covered in the Leave year
 * `bounds`, of a Worker's Standing Time off (`pieces`, of every Type): what
 * its end protects at most of a Type in calendar days (ADR 0085, ADR 0119).
 * Every day from the first to the last of each, Working days or not, but those
 * the protected Type leaves out (`protects`), and together rounded up to a
 * whole one. Open Absence covers to `openTo`, less
 * the Time off it runs into, which has those days.
 */
export function calendarDaysCovered(
  typeId: string,
  bounds: LeaveYearBounds,
  pieces: readonly CoveringTimeOff[],
  openTo: string,
  protects: DaysProtected = {},
) {
  const daysOf = (piece: CoveringTimeOff, within: LeaveYearBounds) =>
    calendarDaysOf(piece, within, openTo, protects);
  let covered = 0;
  for (const piece of pieces) {
    if (piece.typeId !== typeId) continue;
    covered += daysOf(piece, bounds);
    if (piece.lastDay !== null) continue;
    const open = {
      start: piece.firstDay > bounds.start ? piece.firstDay : bounds.start,
      end: openTo < bounds.end ? openTo : bounds.end,
    };
    for (const other of pieces) {
      if (other.lastDay !== null) covered -= daysOf(other, open);
    }
  }
  return roundedUpIn("calendarDays", covered);
}

/** What all of `rule`'s protecting Types so covered ({@link calendarDaysCovered}). */
const calendarDaysProtected = (
  rule: CarryOverRule,
  bounds: LeaveYearBounds,
  pieces: readonly CoveringTimeOff[],
  openTo: string,
  protects: DaysProtected,
) =>
  rule.protectedBy.reduce(
    (total, { typeId }) =>
      total + calendarDaysCovered(typeId, bounds, pieces, openTo, protects),
    0,
  );

/**
 * What `rule`'s protecting Types covered in the Leave year `bounds`, in the
 * unit and by the Day count the protected Type `counts` in: in calendar days by
 * the dates of the Time off's `pieces`, Open Absence to `openTo`, less those
 * left out by the Worker's `calendar`, else by its counted `days`.
 */
export const coveredIn = (
  counts: AmountUnit,
  rule: CarryOverRule,
  bounds: LeaveYearBounds,
  openTo: string,
  {
    days,
    pieces,
    calendar,
  }: {
    days: readonly StandingDay[];
    pieces: readonly CoveringTimeOff[];
    calendar?: WorkingCalendar | undefined;
  },
) =>
  countsEveryDay(counts.unit)
    ? calendarDaysProtected(rule, bounds, pieces, openTo, {
        dayCount: dayCountOf(counts),
        calendar,
      })
    : coveredOf(rule, bounds, days);

/**
 * Whether one of `types` in calendar days has Protected days, which the
 * dates of a Worker's Time off are read for (`calendarDaysCovered`).
 */
export const protectsCalendarDays = (
  types: readonly { settings: { counting: Counting } }[],
) =>
  types.some(
    ({ settings: { counting } }) =>
      counting.per === "leaveYear" &&
      countsEveryDay(counting.unit) &&
      counting.carryOver.protectedBy.length > 0,
  );
