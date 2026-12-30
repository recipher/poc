import {
  type CarryOver,
  type CarryOverExtension,
  type CarryOverPart,
  type ClosedSteps,
  ruleEnding,
  useByField,
  withExtensions,
} from "../lib/carry-overs.ts";
import {
  type DayCountColumns,
  dayCountField,
  dayCountFrom,
  madeByDayCount,
} from "../lib/day-counts.ts";
import {
  type CarryOverRule,
  type LeaveYearUnit,
  tiersFrom,
} from "../lib/policies.ts";
import type { NthLeaveYear } from "../lib/leave-year-setting.ts";
import type { StepsCountFrom } from "../lib/steps.ts";
import {
  firstYearByMonthFrom,
  type FirstYearByMonthRow,
} from "../lib/type-settings/whole-first-year.ts";
import { type StepColumns, stepsFromRows } from "./step-columns.server.ts";
import type { TierPart } from "./tier-parts.server.ts";
import {
  amountFromColumns,
  inDaysColumn,
  inMinutesColumn,
} from "./unit-columns.server.ts";
import {
  type WaitingPeriodColumns,
  waitingPeriodFrom,
} from "./waiting-period-columns.server.ts";
import {
  type ClosedAdditionColumns,
  closedAdditionsFrom,
} from "./yearly-additions.server.ts";
import type { LeaveYearBounds } from "../lib/leave-year.ts";
import { heldInMinutes } from "../lib/unit-facts.ts";

export const carryOverColumns = [
  "id",
  "workerId",
  "typeId",
  "yearFirstDay",
  "yearLastDay",
  "anchor",
  "deficitCarries",
  "allowance",
  "floatingHolidays",
  "leftOver",
  "deficit",
  "protectedDays",
  "unit",
  "allowanceMinutes",
  "leftOverMinutes",
  "deficitMinutes",
  "protectedMinutes",
  "waitingPeriodLength",
  "waitingPeriodUnit",
  "waitingPeriodVariant",
  "pausedBy",
  "takenNextYear",
  "wholeFirstYear",
  "firstYearMonthAmount",
  "firstYearMonthMinutes",
  "firstYearMost",
  "firstYearMostMinutes",
  "wholeLastYearFrom",
  "dayCount",
  "restDay",
  "scalesUp",
  "stepsCountFrom",
  "ownAllowance",
  "ownAllowanceMinutes",
  "cutFromFirstDay",
  "cutFromLastDay",
  "monthsAfterStart",
  "wholeRule",
] as const;

export interface CarryOverRow
  extends WaitingPeriodColumns, DayCountColumns, FirstYearByMonthRow {
  id: string;
  workerId: string;
  typeId: string;
  yearFirstDay: string;
  yearLastDay: string;
  anchor: string;
  deficitCarries: boolean;
  allowance: string | null;
  floatingHolidays: number | null;
  leftOver: string | null;
  deficit: string | null;
  protectedDays: string | null;
  unit: LeaveYearUnit;
  allowanceMinutes: number | null;
  leftOverMinutes: number | null;
  deficitMinutes: number | null;
  protectedMinutes: number | null;
  pausedBy: string[];
  takenNextYear: boolean;
  wholeFirstYear: boolean;
  wholeLastYearFrom: NthLeaveYear | null;
  scalesUp: boolean;
  stepsCountFrom: StepsCountFrom | null;
  ownAllowance: string | null;
  ownAllowanceMinutes: number | null;
  cutFromFirstDay: string | null;
  cutFromLastDay: string | null;
  monthsAfterStart: number | null;
  wholeRule: CarryOverRule | null;
}

interface Amounts {
  allowance: number;
  leftOver: number;
  deficit: number;
  protectedDays: number;
}

const amountsOf = (row: CarryOverRow): Amounts & { unit: LeaveYearUnit } =>
  heldInMinutes(row.unit)
    ? {
        unit: row.unit,
        allowance: row.allowanceMinutes!,
        leftOver: row.leftOverMinutes!,
        deficit: row.deficitMinutes!,
        protectedDays: row.protectedMinutes!,
      }
    : {
        unit: row.unit,
        allowance: Number(row.allowance),
        leftOver: Number(row.leftOver),
        deficit: Number(row.deficit),
        protectedDays: Number(row.protectedDays),
      };

export const allowanceOf = (row: CarryOverRow) => amountsOf(row).allowance;

export function columnsOf(unit: LeaveYearUnit, amounts: Partial<Amounts>) {
  const inHours = heldInMinutes(unit);
  const pick = (value: number | null | undefined, inThisUnit: boolean) =>
    value === undefined ? undefined : inThisUnit ? value : null;
  const columns = {
    allowance: pick(amounts.allowance, !inHours),
    leftOver: pick(amounts.leftOver, !inHours),
    deficit: pick(amounts.deficit, !inHours),
    protectedDays: pick(amounts.protectedDays, !inHours),
    allowanceMinutes: pick(amounts.allowance, inHours),
    leftOverMinutes: pick(amounts.leftOver, inHours),
    deficitMinutes: pick(amounts.deficit, inHours),
    protectedMinutes: pick(amounts.protectedDays, inHours),
  };
  return Object.fromEntries(
    Object.entries(columns).filter(([, value]) => value !== undefined),
  ) as { [K in keyof typeof columns]?: number | null };
}

export interface BesideCarryOver {
  parts: readonly CarryOverPart[];
  tierParts: readonly TierPart[];
  extensions?: readonly CarryOverExtension[];
  steps?: readonly StepColumns[];
  yearlyAdditions?: readonly ClosedAdditionColumns[];
}

export const carryOverOf = (
  row: CarryOverRow,
  { parts, tierParts, extensions, steps, yearlyAdditions }: BesideCarryOver,
): CarryOver & { workerId: string } => {
  const amounts = amountsOf(row);
  const tier = tierParts.find(({ tier }) => tier === 1)!;
  const { cutFrom } = cutFromOf(row);
  // Its first Tier's date as stored, whatever would be worked out now: one
  // from before whole years ran to a Leave year's end stands (ADR 0104).
  const { useBy } = useByField(tier.useBy, row.anchor, tier.expiryMonths);
  const second = secondTierOf(tierParts, cutFrom);
  const protectedBy = parts.flatMap(
    ({ passing, protectorTypeId, expiryMonths }) =>
      passing || protectorTypeId === null
        ? []
        : [{ typeId: protectorTypeId, expiryMonths }],
  );
  const rule = ruleEnding(
    {
      tiers: tiersFrom(
        { cap: tier.cap, expiryMonths: tier.expiryMonths },
        second && { cap: second.cap, expiryMonths: second.expiryMonths },
      ),
      deficitCarries: row.deficitCarries,
      protectedBy: protectedBy.sort((a, b) =>
        a.typeId < b.typeId ? -1 : a.typeId > b.typeId ? 1 : 0,
      ),
    },
    cutFrom,
  );
  const holds = (part: CarryOverPart) =>
    part.passing ||
    rule.protectedBy.some(({ typeId }) => typeId === part.protectorTypeId);
  return withExtensions(
    {
      id: row.id,
      workerId: row.workerId,
      typeId: row.typeId,
      yearFirstDay: row.yearFirstDay,
      yearLastDay: row.yearLastDay,
      anchor: row.anchor,
      ...(cutFrom && {
        cutFrom: { ...cutFrom, ...(useBy && { leftUsableTo: useBy }) },
      }),
      ...monthsAfterStartOf(row),
      ...(amounts.unit !== "days" && { unit: amounts.unit }),
      ...madeByDayCount(amounts.unit, row),
      rule,
      allowance: amounts.allowance,
      ...stepsFieldOf(row, steps),
      ...yearlyAdditionsFieldOf(row, yearlyAdditions),
      ...waitingPeriodFieldOf(row),
      ...pausedByOf(row),
      ...takenNextYearOf(row),
      ...wholeFirstYearOf(row),
      ...firstYearByMonthFrom(row, row.unit),
      ...wholeLastYearOf(row),
      ...scalesUpOf(row),
      ...floatingHolidaysOf(row),
      leftOver: amounts.leftOver,
      days: amounts.deficit < 0 ? amounts.deficit : tier.days,
      ...(useBy && !cutFrom && { useBy }),
      ...(tier.remindedAt === null ? {} : { remindedAt: tier.remindedAt }),
      ...partsOf([
        ...parts.filter(holds).map(partOf),
        ...(second ? [secondPartOf(second)] : []),
      ]),
    },
    extensions,
  );
};

const partsOf = (parts: readonly CarryOverPart[]) =>
  parts.length > 0 ? { parts } : {};

const secondTierOf = (
  tierParts: readonly TierPart[],
  cutFrom: LeaveYearBounds | undefined,
) => (cutFrom ? undefined : tierParts.find(({ tier }) => tier === 2));

const secondPartOf = (part: TierPart): CarryOverPart => ({
  protectorTypeId: null,
  protectorName: null,
  passing: false,
  expiryMonths: part.expiryMonths,
  useBy: part.useBy,
  days: part.days,
  remindedAt: part.remindedAt,
  tier: 2,
});

export const partOf = ({
  id,
  ...part
}: CarryOverPart & { id?: string }): CarryOverPart => ({
  ...((id ?? part.partId) === undefined ? {} : { partId: id ?? part.partId! }),
  protectorTypeId: part.protectorTypeId,
  protectorName: part.protectorName,
  ...(part.carriedFrom === undefined ? {} : { carriedFrom: part.carriedFrom }),
  ...(part.carriedTo === undefined ? {} : { carriedTo: part.carriedTo }),
  passing: part.passing,
  expiryMonths: part.expiryMonths,
  useBy: part.useBy,
  ...(part.covered === undefined
    ? {}
    : { covered: part.covered, coveredInWeeks: part.coveredInWeeks ?? 0 }),
  days: part.days,
  remindedAt: part.remindedAt,
});

export function closedStepsOf(
  row: CarryOverRow,
  rows: readonly StepColumns[] = [],
): ClosedSteps | undefined {
  if (row.stepsCountFrom === null) return undefined;
  const { unit } = row;
  const steps = stepsFromRows(rows, unit, row.stepsCountFrom);
  return (
    steps && {
      ownAllowance: amountFromColumns(
        unit,
        row.ownAllowance,
        row.ownAllowanceMinutes,
      )!,
      ...steps,
    }
  );
}

export const cutFromOf = ({
  cutFromFirstDay: start,
  cutFromLastDay: end,
}: Pick<CarryOverRow, "cutFromFirstDay" | "cutFromLastDay">) =>
  start !== null && end !== null ? { cutFrom: { start, end } } : {};

export const monthsAfterStartOf = ({
  monthsAfterStart,
}: Pick<CarryOverRow, "monthsAfterStart">) =>
  monthsAfterStart === null ? {} : { monthsAfterStart };

const stepsFieldOf = (...of: Parameters<typeof closedStepsOf>) => {
  const steps = closedStepsOf(...of);
  return steps ? { steps } : {};
};

const yearlyAdditionsFieldOf = (
  { unit }: CarryOverRow,
  rows: readonly ClosedAdditionColumns[] = [],
) =>
  rows.length > 0 ? { yearlyAdditions: closedAdditionsFrom(rows, unit) } : {};

export const closedStepsColumns = (
  unit: LeaveYearUnit,
  steps: ClosedSteps | undefined,
) => ({
  stepsCountFrom: steps?.countFrom ?? null,
  ownAllowance: inDaysColumn(unit, steps?.ownAllowance),
  ownAllowanceMinutes: inMinutesColumn(unit, steps?.ownAllowance),
});

/**
 * A Carry-over's Waiting period as a field, from its row (ADR 0098): none
 * where it holds none, its Policy had none or it was made before they
 * were stored.
 */
const waitingPeriodFieldOf = (row: CarryOverRow) => {
  const waitingPeriod = waitingPeriodFrom(row);
  return waitingPeriod ? { waitingPeriod } : {};
};

/**
 * A Carry-over's Paused by list, from its row (ADR 0097, ADR 0098): none
 * where it holds none, its Type was upfront or paused by none, or it was
 * made before they were stored.
 */
const pausedByOf = ({ pausedBy }: Pick<CarryOverRow, "pausedBy">) =>
  pausedBy.length > 0 ? { pausedBy } : {};

/**
 * Whether what a Carry-over's year earned could be taken only from the next
 * (ADR 0125), as a field, from its row: none where it could be as it was
 * earned, or it was made before that was stored.
 */
const takenNextYearOf = ({
  takenNextYear,
}: Pick<CarryOverRow, "takenNextYear">): Pick<CarryOver, "takenNextYear"> =>
  takenNextYear ? { takenNextYear } : {};

/**
 * Whether a Carry-over's year gave joiners the whole of their first, as a
 * field, from its row: none where it didn't, or it was made before that was
 * stored.
 */
const wholeFirstYearOf = ({
  wholeFirstYear,
}: Pick<CarryOverRow, "wholeFirstYear">) =>
  wholeFirstYear ? { wholeFirstYear } : {};

const wholeLastYearOf = ({
  wholeLastYearFrom,
}: Pick<CarryOverRow, "wholeLastYearFrom">) =>
  wholeLastYearFrom ? { wholeLastYearFrom } : {};

const scalesUpOf = ({ scalesUp }: Pick<CarryOverRow, "scalesUp">) =>
  scalesUp ? { scalesUp } : {};

/**
 * A Carry-over's Floating Holidays, from its row: none where it holds
 * null, its Type's Holidays Fixed or it was made before they could float.
 */
const floatingHolidaysOf = ({
  floatingHolidays,
}: Pick<CarryOverRow, "floatingHolidays">) =>
  floatingHolidays === null ? {} : { floatingHolidays };

/**
 * A Carry-over's fields as its History holds them, the twelve months its
 * Leave year was cut from, the months after the Start date it started on,
 * its Steps, with the
 * Type's own Allowance as `ownAllowance`, its Yearly additions, its Waiting period, its Paused by
 * list, whether its leave was taken only from the next, whether it gave joiners the whole first year or what for each full month of it, from which Leave year it
 * gave leavers the whole last one, whether it scaled up and
 * its Day count, each only where it has them, with its `parts`
 * beyond its Tiers only where it has some (as `protectedDays`, the name
 * Changes from before use), and its second Tier's part only where its
 * rule has one (`tierParts`), so Changes from before keep their shape.
 */
export const changeFieldsOf = (
  row: CarryOverRow & { version: number },
  {
    parts,
    tierParts,
    steps: stepRows,
    yearlyAdditions,
  }: Omit<BesideCarryOver, "extensions">,
) => {
  // Its first Tier's cap, expiry and days as its own, as before there were
  // Tiers (ADR 0088), its days the deficit where one carried.
  const first = tierParts.find(({ tier }) => tier === 1)!;
  const cutDown = cutFromOf(row);
  const second = secondTierOf(tierParts, cutDown.cutFrom);
  const amounts = amountsOf(row);
  const steps = closedStepsOf(row, stepRows);
  return {
    id: row.id,
    version: row.version,
    workerId: row.workerId,
    typeId: row.typeId,
    yearFirstDay: row.yearFirstDay,
    yearLastDay: row.yearLastDay,
    anchor: row.anchor,
    ...cutDown,
    ...monthsAfterStartOf(row),
    ...(amounts.unit !== "days" && { unit: amounts.unit }),
    cap: first.cap,
    expiryMonths: first.expiryMonths,
    deficitCarries: row.deficitCarries,
    allowance: amounts.allowance,
    ...(steps && {
      ownAllowance: steps.ownAllowance,
      steps: { countFrom: steps.countFrom, list: steps.list },
    }),
    ...yearlyAdditionsFieldOf(row, yearlyAdditions),
    // Only with one, so Changes from before keep their shape.
    ...waitingPeriodFieldOf(row),
    ...pausedByOf(row),
    ...takenNextYearOf(row),
    ...wholeFirstYearOf(row),
    ...firstYearByMonthFrom(row, row.unit),
    ...wholeLastYearOf(row),
    ...dayCountField(dayCountFrom(row)),
    ...scalesUpOf(row),
    ...floatingHolidaysOf(row),
    leftOver: amounts.leftOver,
    days: amounts.deficit < 0 ? amounts.deficit : first.days,
    // Only with a second Tier, so Changes from before keep their shape.
    ...(second && {
      secondTier: {
        cap: second.cap,
        expiryMonths: second.expiryMonths,
        useBy: second.useBy,
        days: second.days,
      },
    }),
    ...(parts.length > 0
      ? {
          protectedDays: parts.map((part) => ({
            protectorTypeId: part.protectorTypeId,
            passing: part.passing,
            useBy: part.useBy,
            ...(part.passing ? { carriedFrom: part.carriedFrom } : {}),
            ...(part.covered === undefined ? {} : { covered: part.covered }),
            days: part.days,
          })),
        }
      : {}),
  };
};
