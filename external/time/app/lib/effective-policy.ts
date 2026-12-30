import type { IsoWeekday } from "@poc/ui/lib/working-weeks";

import type { CountedIn } from "./day-counts.ts";
import type { FloatingHolidaysTrouble } from "./floating-holidays.ts";
import {
  byCounting,
  type Counting,
  settingsCountedIn,
  fixedHolidays,
  type FullTimeWeek,
  type Holidays,
  givesWholeLastYearFrom,
  isScaledUp,
  losesLeaveToTake,
  type LeaveYearUnit,
  perYearOf,
  type PolicyEntry,
  setsOwnUnit,
  type Timesheet,
  timesheetLower,
  timesheetOff,
  type Type,
  type TypeSettings,
  unitOf,
  workingUnitOf,
} from "./policies.ts";
import { type LeaveYear } from "./leave-year-setting.ts";
import { fullTimeWeekOf, type ProRateBy } from "./pro-rating.ts";
import { countsEveryDay } from "./unit-facts.ts";
import { standardDayMinutes } from "./working-days.ts";
import type { WorkingPattern } from "./working-patterns.ts";

/**
 * Where a layer is: the Default, a Country, one of its Regions, or an
 * Account in either. Each is always said, so none is left out by accident
 * and taken for all of them. `C` is how its Country is known, without
 * `null` where it can't be the Default.
 */
export interface LayerAddress<C extends string | null = string | null> {
  /** `null` for the Default. */
  country: C;
  /** By its ISO 3166-2 code, or `null` for the whole Country. */
  region: string | null;
  /** `null` for every Account. */
  accountId: string | null;
}

export interface PolicyLayer extends LayerAddress {
  id: string;
  leaveYear: LeaveYear | null;
  entries: Record<string, PolicyEntry>;
  holidays?: Holidays | null;
  timesheet?: Timesheet | null;
  /** In minutes, or `null` to leave it to the layer above. */
  standardDay?: number | null;
  fullTimeWeek?: FullTimeWeek | null;
}

export const isAtLayer =
  (at: LayerAddress) =>
  ({ country, region, accountId }: LayerAddress) =>
    country === at.country &&
    region === at.region &&
    accountId === at.accountId;

export const setsNothing = (policy: PolicyLayer) =>
  policy.leaveYear === null &&
  !policy.holidays &&
  !policy.timesheet &&
  !policy.standardDay &&
  !policy.fullTimeWeek &&
  Object.keys(policy.entries).length === 0;

export const depthOf = ({ country, region, accountId }: LayerAddress) => {
  if (country === null) return 0;
  if (accountId === null) return region === null ? 1 : 2;
  return region === null ? 3 : 4;
};

export const isCountrys = (layer: LayerAddress) => depthOf(layer) === 1;

export const isRegions = (layer: LayerAddress) => depthOf(layer) === 2;

export const isAccountsForCountry = (layer: LayerAddress) =>
  depthOf(layer) === 3;

export const isAccountsForRegion = (layer: LayerAddress) =>
  depthOf(layer) === 4;

export const isUnderCountrys = (layer: LayerAddress) => depthOf(layer) > 1;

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
 * where none says. So does when what it earns can be taken, as it's earned
 * where none says (`isTakenNextYear`). Whether joiners get the whole first Leave year does too,
 * off where none says: a layer that earns it monthly passes it on, though it
 * means nothing there (`givesWholeFirstYear`). So does from which leavers get
 * the whole last one (`givesWholeLastYearFrom`), and whether it scales up,
 * past one that isn't pro-rated (`isScaledUp`). An amount joiners get for each
 * full month passes on the same way, but never into another unit, where they get
 * a share: an amount isn't carried across units.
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
  const leftAbove = <
    Setting extends
      | "proRate"
      | "accrual"
      | "canBeTaken"
      | "waitingPeriod"
      | "wholeFirstYear"
      | "wholeLastYearFrom"
      | "scalesUp",
  >(
    setting: Setting,
  ) =>
    counting.per === "leaveYear" &&
    counting[setting] == null &&
    above?.settings.counting.per === "leaveYear"
      ? above.settings.counting[setting]
      : undefined;
  // Leaving Pro-rate to the layer above takes only its "off": on is
  // what a Type that doesn't say does anyway. The whole first and
  // last Leave years and scaling up take only their "on", as off is.
  const offAbove = leftAbove("proRate") === false;
  const accrualAbove = leftAbove("accrual");
  const canBeTakenAbove = leftAbove("canBeTaken");
  const waitingPeriodAbove = leftAbove("waitingPeriod");
  const wholeAbove = leftAbove("wholeFirstYear") === true;
  const byMonthAbove =
    leftAbove("wholeFirstYear") === false &&
    above?.settings.counting.per === "leaveYear" &&
    (counting.unit ?? unitAbove) === unitOf(above.settings)
      ? above.settings.counting.firstYearByMonth
      : undefined;
  const wholeLastAbove = givesWholeLastYearFrom({
    wholeLastYearFrom: leftAbove("wholeLastYearFrom") ?? null,
  });
  const scalesUpAbove = leftAbove("scalesUp") === true;
  return {
    settings:
      inheritsUnit ||
      offAbove ||
      accrualAbove ||
      canBeTakenAbove ||
      waitingPeriodAbove ||
      wholeAbove ||
      byMonthAbove ||
      wholeLastAbove ||
      scalesUpAbove
        ? {
            ...entry,
            counting: {
              ...counting,
              ...(inheritsUnit && { unit: unitAbove }),
              ...(offAbove && { proRate: false }),
              ...(accrualAbove && { accrual: accrualAbove }),
              ...(canBeTakenAbove && { canBeTaken: canBeTakenAbove }),
              ...(waitingPeriodAbove && {
                waitingPeriod: waitingPeriodAbove,
              }),
              ...(wholeAbove && { wholeFirstYear: true }),
              ...(byMonthAbove && {
                wholeFirstYear: false,
                firstYearByMonth: byMonthAbove,
              }),
              ...(wholeLastAbove && { wholeLastYearFrom: wholeLastAbove }),
              ...(scalesUpAbove && { scalesUp: true }),
            } as Counting,
          }
        : entry,
    from: layer,
  };
}

export const scalesUpIn = (
  stack: readonly PolicyLayer[],
  types: readonly Pick<Type, "id">[],
) =>
  types.some(({ id }) => {
    const counting = resolveType(stack, id)?.settings.counting;
    return counting?.per === "leaveYear" && isScaledUp(counting);
  });

export const takesUnitAbove = (entry: PolicyEntry) =>
  entry !== "withdrawn" &&
  !setsOwnUnit(entry.counting.per) &&
  entry.counting.unit == null;

/**
 * Whether what `entry` comes to rests on what the layers above say when it's
 * written: the unit its amounts are in, or whether its leave is taken only from
 * the next Leave year, which its own Carry-over must then be enough for.
 */
export const restsOnAbove = (entry: PolicyEntry) => {
  const perYear = entry === "withdrawn" ? undefined : perYearOf(entry);
  return (
    takesUnitAbove(entry) ||
    (perYear !== undefined &&
      (perYear.accrual == null || perYear.canBeTaken == null))
  );
};

/**
 * Whether `stack` has leave of the Type with `typeId` taken only from the next
 * Leave year, with a Carry-over that wouldn't keep all of it that long
 * (ADR 0125).
 */
export function losesLeaveIn(stack: readonly PolicyLayer[], typeId: string) {
  const resolved = resolveType(stack, typeId);
  const perYear = resolved && perYearOf(resolved.settings);
  return perYear !== undefined && losesLeaveToTake(perYear);
}

export const inheritsAmountsUnit = (entry: PolicyEntry | undefined) =>
  entry !== undefined &&
  entry !== "withdrawn" &&
  (entry.counting.per === "leaveYear" || entry.counting.per === "rolling") &&
  entry.counting.unit == null;

export const unitIn = (
  stack: readonly PolicyLayer[],
  typeId: string,
): LeaveYearUnit => {
  const resolved = resolveType(stack, typeId);
  return resolved ? workingUnitOf(resolved.settings) : "days";
};

export const stackCountedIn = (
  stack: readonly PolicyLayer[],
  typeId: string,
): CountedIn => {
  const resolved = resolveType(stack, typeId);
  return resolved ? settingsCountedIn(resolved.settings) : { unit: "days" };
};

export const countsRollingIn = (
  stack: readonly PolicyLayer[],
  typeId: string,
) => resolveType(stack, typeId)?.settings.counting.per === "rolling";

export const inOwnUnit = (entry: PolicyEntry, inherited: LeaveYearUnit) =>
  inheritsAmountsUnit(entry) && entry !== "withdrawn"
    ? ({
        ...entry,
        counting: { ...entry.counting, unit: inherited } as Counting,
      } satisfies TypeSettings)
    : entry;

export function resolveLeaveYear<L extends PolicyLayer>(
  stack: readonly L[],
): { leaveYear: LeaveYear; from: L } {
  for (const layer of [...stack].reverse()) {
    if (layer.leaveYear) return { leaveYear: layer.leaveYear, from: layer };
  }
  throw new Error("A stack without the Default has no Leave year");
}

export function resolveStandardDay<L extends PolicyLayer>(
  stack: readonly L[],
): { minutes: number; from: L | undefined } {
  for (const layer of [...stack].reverse()) {
    if (layer.standardDay) return { minutes: layer.standardDay, from: layer };
  }
  return { minutes: standardDayMinutes, from: undefined };
}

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

export function resolveHolidays<L extends PolicyLayer>(
  stack: readonly L[],
): ResolvedHolidays<L> {
  for (const layer of [...stack].reverse()) {
    if (layer.holidays) return { holidays: layer.holidays, from: layer };
  }
  return { holidays: fixedHolidays, from: undefined };
}

export interface ResolvedHolidays<L extends PolicyLayer = PolicyLayer> {
  holidays: Holidays;
  from: L | undefined;
}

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

export interface StackWorker {
  country: string;
  region: string | null;
  accountId: string | null;
  accountArchived?: boolean;
}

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

export const holidaysFloatBy = (
  policies: readonly PolicyLayer[],
  worker: StackWorker,
) => resolveHolidays(stackOf(policies, worker)).holidays.kind === "floating";

export interface EffectivePolicy<L extends PolicyLayer = PolicyLayer> {
  stack: L[];
  leaveYear: LeaveYear;
  holidays: ResolvedHolidays<L>;
  timesheet: ResolvedTimesheet<L>;
  standardDay: { minutes: number; from: L | undefined };
  fullTimeWeek: { fullTimeWeek: FullTimeWeek | null; from: L | undefined };
  types: (Resolved<L> & { type: Type })[];
}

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
