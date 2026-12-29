// A Carry-over's row (ADR 0073): the columns it's read with, its amounts
// in the unit it was fixed in, the Carry-over it reads as beside its
// parts (ADR 0085, ADR 0088), and the fields its History holds.

import {
  type CarryOver,
  type CarryOverExtension,
  type CarryOverPart,
  type ClosedSteps,
  expiryDateOf,
  ruleEnding,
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
import type { StepsCountFrom } from "../lib/steps.ts";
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
import type { LeaveYearBounds } from "../lib/leave-year.ts";
import { heldInMinutes } from "../lib/unit-facts.ts";

/** The columns a Carry-over is read with. */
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
  "wholeFirstYear",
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

/** A Carry-over's row, as `carryOverColumns` reads it. */
export interface CarryOverRow extends WaitingPeriodColumns, DayCountColumns {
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
  wholeFirstYear: boolean;
  scalesUp: boolean;
  stepsCountFrom: StepsCountFrom | null;
  ownAllowance: string | null;
  ownAllowanceMinutes: number | null;
  cutFromFirstDay: string | null;
  cutFromLastDay: string | null;
  monthsAfterStart: number | null;
  /** For a year cut down, the rule it would end by were it whole. */
  wholeRule: CarryOverRule | null;
}

/**
 * A Carry-over's amounts, in the unit it was fixed in: its deficit
 * nothing unless one carried, as a deficit fills no Tier part.
 */
interface Amounts {
  allowance: number;
  leftOver: number;
  deficit: number;
  protectedDays: number;
}

/** A row's amounts in its unit: in hours, its minutes columns. */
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

/** The Allowance `row`'s Carry-over was fixed by, in its unit. */
export const allowanceOf = (row: CarryOverRow) => amountsOf(row).allowance;

/**
 * The columns that hold `amounts` in `unit`, the other unit's null: those
 * given, so an update sets only what it changes.
 */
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

/** What's stored beside a Carry-over's row. */
export interface BesideCarryOver {
  /** Its parts beyond its Tiers. */
  parts: readonly CarryOverPart[];
  tierParts: readonly TierPart[];
  extensions?: readonly CarryOverExtension[];
  steps?: readonly StepColumns[];
}

/**
 * A Carry-over, with whose it is, from its row, its stored `parts` beyond
 * its Tiers and its `tierParts` (ADR 0088): its rule's protecting Types
 * are its newly Protected parts', its Tiers its Tier parts', its days
 * carried what its first Tier part holds, or its row's deficit,
 * and a second Tier part's days a part after the others; its parts'
 * use-by dates with any `extensions` of them, and the Steps its
 * `steps` hold. One of a year cut down goes by the rule such a year ends
 * by (`ruleEnding`), whatever its parts still hold of the one it had whole.
 */
export const carryOverOf = (
  row: CarryOverRow,
  { parts, tierParts, extensions, steps }: BesideCarryOver,
): CarryOver & { workerId: string } => {
  const amounts = amountsOf(row);
  const tier = tierParts.find(({ tier }) => tier === 1)!;
  const { cutFrom } = cutFromOf(row);
  // Its first Tier's date as stored, where the next Leave year ends on
  // another day than twelve months on.
  const leftUsableTo =
    tier.useBy === null ||
    tier.useBy === expiryDateOf(row.anchor, tier.expiryMonths)
      ? {}
      : { leftUsableTo: tier.useBy };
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
      ...(cutFrom && { cutFrom: { ...cutFrom, ...leftUsableTo } }),
      ...monthsAfterStartOf(row),
      ...(amounts.unit !== "days" && { unit: amounts.unit }),
      ...madeByDayCount(amounts.unit, row),
      rule,
      allowance: amounts.allowance,
      ...stepsFieldOf(row, steps),
      ...waitingPeriodFieldOf(row),
      ...pausedByOf(row),
      ...wholeFirstYearOf(row),
      ...scalesUpOf(row),
      ...floatingHolidaysOf(row),
      leftOver: amounts.leftOver,
      days: amounts.deficit < 0 ? amounts.deficit : tier.days,
      ...(tier.remindedAt === null ? {} : { remindedAt: tier.remindedAt }),
      ...partsOf([
        ...parts.filter(holds).map(partOf),
        ...(second ? [secondPartOf(second)] : []),
      ]),
    },
    extensions,
  );
};

/** A Carry-over's parts beyond its first Tier, where it has any. */
const partsOf = (parts: readonly CarryOverPart[]) =>
  parts.length > 0 ? { parts } : {};

/** The second Tier's part among `tierParts`: none out of a cut-down year, whatever's stored. */
const secondTierOf = (
  tierParts: readonly TierPart[],
  cutFrom: LeaveYearBounds | undefined,
) => (cutFrom ? undefined : tierParts.find(({ tier }) => tier === 2));

/** A second Tier's part as a Carry-over holds it, beside its other parts. */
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

/** A part as a Carry-over holds it, without where it's stored. */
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

/**
 * The Steps a Carry-over's year closed by (ADR 0105), from its row and
 * `rows` of its Steps: none where it holds none.
 */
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

/**
 * The twelve months a cut-down Leave year was cut from (ADR 0106), as a
 * field, from its Carry-over's row: none for a whole one.
 */
export const cutFromOf = ({
  cutFromFirstDay: start,
  cutFromLastDay: end,
}: Pick<CarryOverRow, "cutFromFirstDay" | "cutFromLastDay">) =>
  start !== null && end !== null ? { cutFrom: { start, end } } : {};

/**
 * The months after the Start date a Leave year started on (ADR 0104), as a
 * field, from its Carry-over's row: none for a fixed day and month.
 */
export const monthsAfterStartOf = ({
  monthsAfterStart,
}: Pick<CarryOverRow, "monthsAfterStart">) =>
  monthsAfterStart === null ? {} : { monthsAfterStart };

/** A Carry-over's Steps as a field, none where it holds none. */
const stepsFieldOf = (...of: Parameters<typeof closedStepsOf>) => {
  const steps = closedStepsOf(...of);
  return steps ? { steps } : {};
};

/** The columns that hold `steps` in `unit`, beside their rows, all null for none. */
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
 * Whether a Carry-over's year gave joiners the whole of their first, as a
 * field, from its row: none where it didn't, or it was made before that was
 * stored.
 */
const wholeFirstYearOf = ({
  wholeFirstYear,
}: Pick<CarryOverRow, "wholeFirstYear">) =>
  wholeFirstYear ? { wholeFirstYear } : {};

/** Whether its year's Allowance scaled up for more than full-time, alike. */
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
 * Type's own Allowance as `ownAllowance`, its Waiting period, its Paused by
 * list, whether it gave joiners the whole first year, whether it scaled up and
 * its Day count, each only where it has them, with its `parts`
 * beyond its Tiers only where it has some (as `protectedDays`, the name
 * Changes from before use), and its second Tier's part only where its
 * rule has one (`tierParts`), so Changes from before keep their shape.
 */
export const changeFieldsOf = (
  row: CarryOverRow & { version: number },
  { parts, tierParts, steps: stepRows }: Omit<BesideCarryOver, "extensions">,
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
    // Only with one, so Changes from before keep their shape.
    ...waitingPeriodFieldOf(row),
    ...pausedByOf(row),
    ...wholeFirstYearOf(row),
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
