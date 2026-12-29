/**
 * A Worker's Effective Policy (ADR 0070, ADR 0121): the Default Policy,
 * their own Country's Policy, their Region's, their Account's in that
 * Country, and their Account's for that Region, taken together Type by Type. Pure and client-safe: the Policy pages draw each
 * column of a stack with it, and later pages resolve a Worker's with it on
 * every read, as nothing stores it.
 */
import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

import type { CountedIn } from "./day-counts.ts";
import type { FloatingHolidaysTrouble } from "./floating-holidays.ts";
import {
  byCounting,
  type Counting,
  countedInOf,
  fixedHolidays,
  type FullTimeWeek,
  type Holidays,
  isScaledUp,
  type LeaveYearUnit,
  type PolicyEntry,
  setsOwnUnit,
  type Timesheet,
  timesheetLower,
  timesheetOff,
  type Type,
  type TypeSettings,
  workingUnitOf,
} from "./policies.ts";
import { type LeaveYear } from "./leave-year-setting.ts";
import { fullTimeWeekOf, type ProRateBy } from "./pro-rating.ts";
import { countsEveryDay } from "./unit-facts.ts";
import { standardDayMinutes } from "./working-days.ts";
import type { WorkingPattern } from "./working-patterns.ts";

/** One layer of a stack: a Policy, by what it sets. */
export interface PolicyLayer {
  id: string;
  /** Its Country, or `null` for the Default. */
  country: string | null;
  /** Its Region in that Country, by its ISO 3166-2 code, or `null` for all of it. */
  region: string | null;
  /** Its Account, for an Account Policy, or `null`. */
  accountId: string | null;
  /** When its Leave year starts, or `null` to leave it to the layer above. */
  leaveYear: LeaveYear | null;
  /** What it sets or withdraws, by Type id: a Type it doesn't list is left to the layer above. */
  entries: Record<string, PolicyEntry>;
  /** What it makes Holidays, or `null` (or nothing) to leave them to the layer above. */
  holidays?: Holidays | null;
  /** What it makes the Timesheet, or `null` (or nothing) to leave it to the layer above. */
  timesheet?: Timesheet | null;
  /**
   * How long it makes a Standard day, in minutes, or `null` (or nothing)
   * to leave it to the layer above.
   */
  standardDay?: number | null;
  /**
   * What it takes as full-time, or `null` (or nothing) to leave it to the
   * layer above.
   */
  fullTimeWeek?: FullTimeWeek | null;
}

/** Where a layer is: its Country, Region and Account, each `null` for all. */
export type LayerAddress = Pick<
  PolicyLayer,
  "country" | "region" | "accountId"
>;

/** Whether a layer is the one of `at`'s Country, Region and Account. */
export const isAtLayer =
  (at: LayerAddress) =>
  ({ country, region, accountId }: LayerAddress) =>
    country === at.country &&
    region === at.region &&
    accountId === at.accountId;

/**
 * Whether a Policy sets nothing itself, as adding one leaves it: it changes
 * nothing, so it can be set up as if there were none there.
 */
export const setsNothing = (policy: PolicyLayer) =>
  policy.leaveYear === null &&
  !policy.holidays &&
  !policy.timesheet &&
  !policy.standardDay &&
  !policy.fullTimeWeek &&
  Object.keys(policy.entries).length === 0;

/**
 * How far down a stack a layer is, from 0: the Default, a Country's, a
 * Region's, an Account's for a whole Country, and an Account's for a Region.
 */
export const depthOf = ({ country, region, accountId }: LayerAddress) => {
  if (country === null) return 0;
  if (accountId === null) return region === null ? 1 : 2;
  return region === null ? 3 : 4;
};

/** Whether a layer is a Country's own, for every Region and Account there. */
export const isCountrys = (layer: LayerAddress) => depthOf(layer) === 1;

/** Whether a layer is a Region's own, for every Account there. */
export const isRegions = (layer: LayerAddress) => depthOf(layer) === 2;

/** Whether a layer is an Account's for a whole Country. */
export const isAccountsForCountry = (layer: LayerAddress) =>
  depthOf(layer) === 3;

/** Whether a layer is an Account's for one Region. */
export const isAccountsForRegion = (layer: LayerAddress) =>
  depthOf(layer) === 4;

/** Whether a layer sits under a Country's: a Region's, or either of an Account's. */
export const isUnderCountrys = (layer: LayerAddress) => depthOf(layer) > 1;

/** What a stack comes to for one Type: its settings and the layer that set them. */
export interface Resolved<L extends PolicyLayer = PolicyLayer> {
  settings: TypeSettings;
  from: L;
}

/**
 * What `stack`, top layer first, comes to for the Type with `typeId`: each
 * layer that lists it replaces all its settings, or withdraws it. Nothing
 * when no layer offers it, or the last that lists it withdraws it. A Type
 * that sets no unit, counting per Leave year, per Rolling period or not at
 * all, inherits the unit of what the layers above come to, days where
 * nothing is above, though never their Day count (ADR 0119); one counted per Occasion or per Arrival has its own. One that
 * counts per Leave year and leaves `proRate` to the layer above takes what
 * the layers above come to, pro-rating where none says. Accrual inherits
 * the same way, upfront where none says, and the Waiting period, none
 * where none says. Whether joiners get the whole first Leave year does too,
 * off where none says: a layer that earns it monthly passes it on, though it
 * means nothing there (`givesWholeFirstYear`). So does whether it scales up,
 * past one that isn't pro-rated (`isScaledUp`).
 *
 * An Account's layer for a whole Country hides all its Region's says of a
 * Type it sets (ADR 0121), so what it leaves to the layers above is the
 * Country's: its amounts are in one unit in every Region.
 */
export function resolveType<L extends PolicyLayer>(
  stack: readonly L[],
  typeId: string,
): Resolved<L> | undefined {
  let resolved: Resolved<L> | undefined;
  // What the layers for no Region come to by themselves.
  let withoutRegion: Resolved<L> | undefined;
  for (const layer of stack) {
    const entry = layer.entries[typeId];
    if (entry === undefined) continue;
    const above =
      layer.accountId !== null && layer.region === null
        ? withoutRegion
        : resolved;
    resolved =
      entry === "withdrawn" ? undefined : resolvedBy(layer, entry, above);
    if (layer.region === null) withoutRegion = resolved;
  }
  return resolved;
}

/** `entry`, what `layer` says of a Type, with what it leaves to `above` taken from there. */
function resolvedBy<L extends PolicyLayer>(
  layer: L,
  entry: TypeSettings,
  above: Resolved<L> | undefined,
): Resolved<L> {
  // A unit left to the layers above is theirs, days where they set
  // none: a Policy's amounts are in it, as writing it keeps them
  // (`setPolicyType` refuses to leave one in another).
  const { counting } = entry;
  const unitAbove =
    takesUnitAbove(entry) && above ? workingUnitOf(above.settings) : "days";
  // Days go unsaid, as they do where no layer sets a unit.
  const inheritsUnit = unitAbove !== "days";
  // Leaving Pro-rate to the layer above takes only its "off": on is
  // what a Type that doesn't say does anyway.
  const offAbove =
    counting.per === "leaveYear" &&
    counting.proRate == null &&
    above?.settings.counting.per === "leaveYear" &&
    above.settings.counting.proRate === false;
  const accrualAbove =
    counting.per === "leaveYear" &&
    counting.accrual == null &&
    above?.settings.counting.per === "leaveYear"
      ? above.settings.counting.accrual
      : undefined;
  const waitingPeriodAbove =
    counting.per === "leaveYear" &&
    counting.waitingPeriod == null &&
    above?.settings.counting.per === "leaveYear"
      ? above.settings.counting.waitingPeriod
      : undefined;
  const wholeAbove =
    counting.per === "leaveYear" &&
    counting.wholeFirstYear == null &&
    above?.settings.counting.per === "leaveYear" &&
    above.settings.counting.wholeFirstYear === true;
  const scalesUpAbove =
    counting.per === "leaveYear" &&
    counting.scalesUp == null &&
    above?.settings.counting.per === "leaveYear" &&
    above.settings.counting.scalesUp === true;
  return {
    settings:
      inheritsUnit ||
      offAbove ||
      accrualAbove ||
      waitingPeriodAbove ||
      wholeAbove ||
      scalesUpAbove
        ? {
            ...entry,
            counting: {
              ...counting,
              ...(inheritsUnit && { unit: unitAbove }),
              ...(offAbove && { proRate: false }),
              ...(accrualAbove && { accrual: accrualAbove }),
              ...(waitingPeriodAbove && {
                waitingPeriod: waitingPeriodAbove,
              }),
              ...(wholeAbove && { wholeFirstYear: true }),
              ...(scalesUpAbove && { scalesUp: true }),
            } as Counting,
          }
        : entry,
    from: layer,
  };
}

/** Whether `stack` scales any of `types` up per Leave year for more than full-time. */
export const scalesUpIn = (
  stack: readonly PolicyLayer[],
  types: readonly Pick<Type, "id">[],
) =>
  types.some(({ id }) => {
    const counting = resolveType(stack, id)?.settings.counting;
    return counting?.per === "leaveYear" && isScaledUp(counting);
  });

/**
 * Whether `entry` leaves its unit to the layers above, whether or not it
 * has amounts in it: one that doesn't count passes theirs on to those below.
 */
export const takesUnitAbove = (entry: PolicyEntry) =>
  entry !== "withdrawn" &&
  !setsOwnUnit(entry.counting.per) &&
  entry.counting.unit == null;

/**
 * Whether `entry` counts per Leave year or per Rolling period with its
 * unit left to the layers above, so has amounts in the unit they come to.
 */
export const inheritsAmountsUnit = (entry: PolicyEntry | undefined) =>
  entry !== undefined &&
  entry !== "withdrawn" &&
  (entry.counting.per === "leaveYear" || entry.counting.per === "rolling") &&
  entry.counting.unit == null;

/**
 * The unit `stack` comes to for the Type with `typeId`, as a layer under
 * it that leaves its unit to it takes: hours, or days, where it counts the
 * Type in days or offers it nowhere.
 */
export const unitIn = (
  stack: readonly PolicyLayer[],
  typeId: string,
): LeaveYearUnit => {
  const resolved = resolveType(stack, typeId);
  return resolved ? workingUnitOf(resolved.settings) : "days";
};

/**
 * What Time off of the Type with `typeId`, for no Arrival or Occasion,
 * counts in by `stack`: Working days where it offers it nowhere.
 */
export const countedInBy = (
  stack: readonly PolicyLayer[],
  typeId: string,
): CountedIn => {
  const resolved = resolveType(stack, typeId);
  return resolved ? countedInOf(resolved.settings) : { unit: "days" };
};

/** Whether `stack` counts the Type with `typeId` per Rolling period. */
export const countsRollingIn = (
  stack: readonly PolicyLayer[],
  typeId: string,
) => resolveType(stack, typeId)?.settings.counting.per === "rolling";

/**
 * `entry` with `inherited`, the unit the layers above come to, as its own
 * where it has amounts in it and says no unit; any other as it is.
 */
export const inOwnUnit = (entry: PolicyEntry, inherited: LeaveYearUnit) =>
  inheritsAmountsUnit(entry) && entry !== "withdrawn"
    ? ({
        ...entry,
        counting: { ...entry.counting, unit: inherited } as Counting,
      } satisfies TypeSettings)
    : entry;

/**
 * When `stack`'s Leave year starts: the nearest layer to the bottom that
 * sets it, and that layer. The Default always does, so a stack that starts
 * with it always has one.
 */
export function resolveLeaveYear<L extends PolicyLayer>(
  stack: readonly L[],
): { leaveYear: LeaveYear; from: L } {
  for (const layer of [...stack].reverse()) {
    if (layer.leaveYear) return { leaveYear: layer.leaveYear, from: layer };
  }
  throw new Error("A stack without the Default has no Leave year");
}

/**
 * How long `stack`'s Standard day is, in minutes: the nearest layer to the
 * bottom that sets it, and that layer, or 8h, from no layer, where none
 * does, as for a stack the Default isn't read into.
 */
export function resolveStandardDay<L extends PolicyLayer>(
  stack: readonly L[],
): { minutes: number; from: L | undefined } {
  for (const layer of [...stack].reverse()) {
    if (layer.standardDay) return { minutes: layer.standardDay, from: layer };
  }
  return { minutes: standardDayMinutes, from: undefined };
}

/**
 * What `stack` takes as full-time: the nearest layer to the bottom that
 * sets it, and that layer, or `null`, from no layer, where none does: the
 * Worker's Working week × Standard day then (`fullTimeWeekOf`).
 */
export function resolveFullTimeWeek<L extends PolicyLayer>(
  stack: readonly L[],
): { fullTimeWeek: FullTimeWeek | null; from: L | undefined } {
  for (const layer of [...stack].reverse()) {
    if (layer.fullTimeWeek) {
      return { fullTimeWeek: layer.fullTimeWeek, from: layer };
    }
  }
  return { fullTimeWeek: null, from: undefined };
}

/**
 * What `policy` pro-rates a Worker's Allowances by, given their Working
 * week and Working patterns (a `WorkingCalendarInput`, `HeldHolidays` or
 * `WorkingCalendar` has both): the patterns, and the Full-time week it
 * sets, or their Working week × its Standard day.
 */
export const proRateByOf = (
  policy: Pick<EffectivePolicy, "fullTimeWeek" | "standardDay">,
  {
    workingWeek,
    patterns = [],
  }: {
    workingWeek: readonly IsoWeekday[];
    patterns?: readonly WorkingPattern[] | undefined;
  },
): ProRateBy => ({
  patterns,
  fullTimeWeek: fullTimeWeekOf(
    policy.fullTimeWeek.fullTimeWeek,
    workingWeek,
    policy.standardDay.minutes,
  ),
});

/**
 * What `stack`'s Holidays are: the nearest layer to the bottom that sets
 * them, and that layer, or Fixed, from no layer, where none does.
 */
export function resolveHolidays<L extends PolicyLayer>(
  stack: readonly L[],
): ResolvedHolidays<L> {
  for (const layer of [...stack].reverse()) {
    if (layer.holidays) return { holidays: layer.holidays, from: layer };
  }
  return { holidays: fixedHolidays, from: undefined };
}

/** What a stack's Holidays come to, and the layer that set them, if one did. */
export interface ResolvedHolidays<L extends PolicyLayer = PolicyLayer> {
  holidays: Holidays;
  from: L | undefined;
}

/** What a stack's Timesheet comes to, and the layer that set it, if one did. */
export interface ResolvedTimesheet<L extends PolicyLayer = PolicyLayer> {
  timesheet: Timesheet;
  from: L | undefined;
}

/**
 * What `stack`'s Timesheet is (ADR 0075): the nearest layer to the bottom
 * that sets it, with its Required date, and that layer, or Off, from no
 * layer, where none does. An Account Policy lower than what the stack
 * above it comes to is lifted to that, date and all: it may raise its
 * Country's setting, never lower it.
 */
export function resolveTimesheet<L extends PolicyLayer>(
  stack: readonly L[],
): ResolvedTimesheet<L> {
  let resolved: ResolvedTimesheet<L> = {
    timesheet: timesheetOff,
    from: undefined,
  };
  for (const layer of stack) {
    if (!layer.timesheet) continue;
    if (
      layer.accountId !== null &&
      timesheetLower(layer.timesheet, resolved.timesheet)
    ) {
      continue;
    }
    resolved = { timesheet: layer.timesheet, from: layer };
  }
  return resolved;
}

/**
 * Why Floating Holidays add nothing in `stack`: the Type they float into
 * is withdrawn by a layer, doesn't count against an Entitlement, counts
 * per Occasion or per Arrival, or per Leave year in calendar days, or is
 * offered by no layer. Nothing when they're Fixed, or float into a Type
 * that counts. A Type they float into is never Archived: Archiving it is
 * refused.
 */
export function floatingHolidaysTrouble(
  stack: readonly PolicyLayer[],
): FloatingHolidaysTrouble | undefined {
  const { holidays } = resolveHolidays(stack);
  if (holidays.kind === "fixed") return undefined;
  if (!resolveType(stack, holidays.typeId)) {
    return stack.some((layer) => layer.entries[holidays.typeId] !== undefined)
      ? "withdrawn"
      : "notOffered";
  }
  return byCounting<FloatingHolidaysTrouble | undefined>(
    resolveType(stack, holidays.typeId)!.settings.counting,
    {
      none: () => "notCounting",
      leaveYear: ({ unit }) =>
        countsEveryDay(unit) ? "countsCalendarDays" : undefined,
      rolling: () => "countsPerRollingPeriod",
      occasion: () => "countsPerOccasion",
      arrival: () => "countsPerArrival",
    },
  );
}

/**
 * Whether the Type with `typeId` counts against an Entitlement per Leave
 * year in `stack`, as Floating Holidays need: offered, whether it's
 * Archived or not, and counting per Leave year.
 */
export function countsPerLeaveYearIn(
  stack: readonly PolicyLayer[],
  typeId: string,
) {
  const resolved = resolveType(stack, typeId);
  return resolved
    ? byCounting(resolved.settings.counting, {
        none: () => false,
        leaveYear: () => true,
        rolling: () => false,
        occasion: () => false,
        arrival: () => false,
      })
    : false;
}

/** Who a stack is for: a Worker's Country, Region, Account and whether it's Archived. */
export interface StackWorker {
  country: string;
  /** Their Region, or `null` for none: they have their Country's rules then. */
  region: string | null;
  /** Their Account, or `null` when Unallocated. */
  accountId: string | null;
  /** Their Account's Policy plays no part while it's Archived. */
  accountArchived?: boolean;
}

/**
 * The stack that applies to a Worker in `country` with the Account
 * `accountId` (`null` when Unallocated): the Default, then those there are
 * of the Country's Policy, their Region's, if they have one, the Account's
 * in that Country and the Account's for that Region, unless the Account is
 * Archived. `policies` are those in use, the Default among them.
 */
export function stackOf<L extends PolicyLayer>(
  policies: readonly L[],
  { country, region, accountId, accountArchived = false }: StackWorker,
): L[] {
  const accounts = accountId === null || accountArchived ? [] : [accountId];
  return [
    { country: null, region: null, accountId: null },
    ...[null, ...accounts].flatMap((accountId) =>
      [null, ...(region === null ? [] : [region])].map((region) => ({
        country,
        region,
        accountId,
      })),
    ),
  ].flatMap((at) => policies.find(isAtLayer(at)) ?? []);
}

/**
 * Whether, by the Policies in use `policies`, the Effective Policy of
 * `worker` makes their Holidays Floating (ADR 0078).
 */
export const holidaysFloatBy = (
  policies: readonly PolicyLayer[],
  worker: StackWorker,
) => resolveHolidays(stackOf(policies, worker)).holidays.kind === "floating";

/** A Worker's Effective Policy. */
export interface EffectivePolicy<L extends PolicyLayer = PolicyLayer> {
  /** The Policies it's made of, the Default first. */
  stack: L[];
  /** When their Leave year starts, the same for every Type. */
  leaveYear: LeaveYear;
  /** Whether their Holidays are Fixed or Floating, and the layer that says so. */
  holidays: ResolvedHolidays<L>;
  /** Their Timesheet, with its Required date, and the layer that says so. */
  timesheet: ResolvedTimesheet<L>;
  /** How long their Standard day is, in minutes, and the layer that says so. */
  standardDay: { minutes: number; from: L | undefined };
  /**
   * What it takes as full-time, and the layer that says so, or `null`
   * where none does: their Working week × Standard day (`proRateByOf`).
   */
  fullTimeWeek: { fullTimeWeek: FullTimeWeek | null; from: L | undefined };
  /**
   * The Types they may take, in `types`' order, with each one's settings
   * and the layer that set them. No Archived Type is offered.
   */
  types: (Resolved<L> & { type: Type })[];
}

/**
 * The Effective Policy of a Worker in their own `country` and `region` with
 * the Account `accountId` (`null` when Unallocated), from the `policies` in use and
 * every Type. Their Account's Policy plays no part while `accountArchived`.
 */
export function effectivePolicy<L extends PolicyLayer>({
  policies,
  types,
  worker,
  accountArchived,
}: {
  policies: readonly L[];
  types: readonly Type[];
  worker: Omit<StackWorker, "accountArchived">;
  accountArchived: boolean;
}): EffectivePolicy<L> {
  const stack = stackOf(policies, { ...worker, accountArchived });
  return {
    stack,
    leaveYear: resolveLeaveYear(stack).leaveYear,
    holidays: resolveHolidays(stack),
    timesheet: resolveTimesheet(stack),
    standardDay: resolveStandardDay(stack),
    fullTimeWeek: resolveFullTimeWeek(stack),
    types: types
      .filter((type) => !type.archived)
      .flatMap((type) => {
        const resolved = resolveType(stack, type.id);
        return resolved ? [{ type, ...resolved }] : [];
      }),
  };
}
