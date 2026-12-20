// A Carry-over's row (ADR 0073): the columns it's read with, its amounts
// in the unit it was fixed in, the Carry-over it reads as beside its
// parts (ADR 0085, ADR 0088), and the fields its History holds.

import {
  type CarryOver,
  type CarryOverExtension,
  type CarryOverPart,
  withExtensions,
} from "../lib/carry-overs.ts";
import {
  type DayUnit,
  tiersFrom,
  type WaitingPeriod,
  type WaitingPeriodUnit,
  type WaitingPeriodVariant,
} from "../lib/policies.ts";
import type { TierPart } from "./tier-parts.server.ts";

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
] as const;

/** A Carry-over's row, as `carryOverColumns` reads it. */
export interface CarryOverRow {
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
  unit: string;
  allowanceMinutes: number | null;
  leftOverMinutes: number | null;
  deficitMinutes: number | null;
  protectedMinutes: number | null;
  waitingPeriodLength: number | null;
  waitingPeriodUnit: WaitingPeriodUnit | null;
  waitingPeriodVariant: WaitingPeriodVariant | null;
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
const amountsOf = (row: CarryOverRow): Amounts & { unit: DayUnit } =>
  row.unit === "hours"
    ? {
        unit: "hours",
        allowance: row.allowanceMinutes!,
        leftOver: row.leftOverMinutes!,
        deficit: row.deficitMinutes!,
        protectedDays: row.protectedMinutes!,
      }
    : {
        unit: "days",
        allowance: Number(row.allowance),
        leftOver: Number(row.leftOver),
        deficit: Number(row.deficit),
        protectedDays: Number(row.protectedDays),
      };

/**
 * The columns that hold `amounts` in `unit`, the other unit's null: those
 * given, so an update sets only what it changes.
 */
export function columnsOf(unit: DayUnit, amounts: Partial<Amounts>) {
  const inHours = unit === "hours";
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

/**
 * A Carry-over, with whose it is, from its row, its stored `parts` beyond
 * its Tiers and its `tierParts` (ADR 0088): its rule's protecting Types
 * are its newly Protected parts', its Tiers its Tier parts', its days
 * carried what its first Tier part holds, or its row's deficit,
 * and a second Tier part's days a part after the others; its parts'
 * use-by dates with any `extensions` of them.
 */
export const carryOverOf = (
  row: CarryOverRow,
  parts: readonly CarryOverPart[] | undefined,
  tierParts: readonly TierPart[],
  extensions?: readonly CarryOverExtension[],
): CarryOver & { workerId: string } => {
  const amounts = amountsOf(row);
  const tier = tierParts.find(({ tier }) => tier === 1)!;
  const second = tierParts.find(({ tier }) => tier === 2);
  return withExtensions(
    {
      id: row.id,
      workerId: row.workerId,
      typeId: row.typeId,
      yearFirstDay: row.yearFirstDay,
      yearLastDay: row.yearLastDay,
      anchor: row.anchor,
      ...(amounts.unit === "hours" ? { unit: amounts.unit } : {}),
      rule: {
        tiers: tiersFrom(
          { cap: tier.cap, expiryMonths: tier.expiryMonths },
          second && { cap: second.cap, expiryMonths: second.expiryMonths },
        ),
        deficitCarries: row.deficitCarries,
        protectedBy: (parts ?? [])
          .flatMap(({ passing, protectorTypeId, expiryMonths }) =>
            passing || protectorTypeId === null
              ? []
              : [{ typeId: protectorTypeId, expiryMonths }],
          )
          .sort((a, b) =>
            a.typeId < b.typeId ? -1 : a.typeId > b.typeId ? 1 : 0,
          ),
      },
      allowance: amounts.allowance,
      ...waitingPeriodOf(row),
      ...floatingHolidaysOf(row),
      leftOver: amounts.leftOver,
      days: amounts.deficit < 0 ? amounts.deficit : tier.days,
      ...(tier.remindedAt === null ? {} : { remindedAt: tier.remindedAt }),
      ...partsOf([
        ...(parts ?? []).map(partOf),
        ...(second ? [secondPartOf(second)] : []),
      ]),
    },
    extensions,
  );
};

/** A Carry-over's parts beyond its first Tier, where it has any. */
const partsOf = (parts: readonly CarryOverPart[]) =>
  parts.length > 0 ? { parts } : {};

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
export const partOf = (
  part: CarryOverPart & { id?: string },
): CarryOverPart => ({
  ...(part.id === undefined ? {} : { partId: part.id }),
  protectorTypeId: part.protectorTypeId,
  protectorName: part.protectorName,
  ...(part.carriedFrom === undefined ? {} : { carriedFrom: part.carriedFrom }),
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
 * A Carry-over's Waiting period, from its row (ADR 0098): none where it
 * holds none, its Policy had none or it was made before they were stored.
 */
export const waitingPeriodOf = ({
  waitingPeriodLength: length,
  waitingPeriodUnit: unit,
  waitingPeriodVariant: variant,
}: Pick<
  CarryOverRow,
  "waitingPeriodLength" | "waitingPeriodUnit" | "waitingPeriodVariant"
>): { waitingPeriod?: WaitingPeriod } =>
  length === null || unit === null || variant === null
    ? {}
    : { waitingPeriod: { length, unit, variant } };

/** The columns that hold `waitingPeriod`, all null for none. */
export const waitingPeriodColumns = (waitingPeriod: WaitingPeriod | null) => ({
  waitingPeriodLength: waitingPeriod?.length ?? null,
  waitingPeriodUnit: waitingPeriod?.unit ?? null,
  waitingPeriodVariant: waitingPeriod?.variant ?? null,
});

/**
 * A Carry-over's Floating Holidays, from its row: none where it holds
 * null, its Type's Holidays Fixed or it was made before they could float.
 */
const floatingHolidaysOf = ({
  floatingHolidays,
}: Pick<CarryOverRow, "floatingHolidays">) =>
  floatingHolidays === null ? {} : { floatingHolidays };

/**
 * A Carry-over's fields as its History holds them, its Waiting period
 * only where it has one, with its `parts`
 * beyond its Tiers only where it has some (as `protectedDays`, the name
 * Changes from before use), and its second Tier's part only where its
 * rule has one (`tierParts`), so Changes from before keep their shape.
 */
export const changeFieldsOf = (
  row: CarryOverRow & { version: number },
  parts: readonly CarryOverPart[],
  tierParts: readonly TierPart[],
) => {
  // Its first Tier's cap, expiry and days as its own, as before there were
  // Tiers (ADR 0088), its days the deficit where one carried.
  const first = tierParts.find(({ tier }) => tier === 1)!;
  const second = tierParts.find(({ tier }) => tier === 2);
  const amounts = amountsOf(row);
  return {
    id: row.id,
    version: row.version,
    workerId: row.workerId,
    typeId: row.typeId,
    yearFirstDay: row.yearFirstDay,
    yearLastDay: row.yearLastDay,
    anchor: row.anchor,
    ...(amounts.unit === "hours" ? { unit: amounts.unit } : {}),
    cap: first.cap,
    expiryMonths: first.expiryMonths,
    deficitCarries: row.deficitCarries,
    allowance: amounts.allowance,
    // Only with one, so Changes from before keep their shape.
    ...waitingPeriodOf(row),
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
