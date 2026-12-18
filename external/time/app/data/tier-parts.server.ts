// A Carry-over's Tier parts (ADR 0088): its days carried by the ordinary
// rule, a part per Tier of the rule it was fixed by, each with the Tier's
// cap and expiry, its use-by date, the days it kept and its reminded mark
// (which reminding reads and writes).
// A deficit fills no part: the Carry-over holds it in its own `deficit`.
// The Carry-over's own `cap`, `expiry_months`, `days` and `reminded_at`
// are still written beside them, for the server a deploy behind (ADR 0012).
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { expiryDateOf } from "../lib/carry-overs.ts";
import { groupedBy } from "../lib/grouped.ts";
import {
  type Cap,
  type CarryOverRule,
  type DayUnit,
  type TierNumber,
  unlimited,
  type Unit,
} from "../lib/policies.ts";
import {
  amountFromColumns,
  inDaysColumn,
  inMinutesColumn,
} from "./unit-columns.server.ts";

/**
 * The cap the old columns hold for a Tier with no limit, for the server a
 * deploy behind (migration 2026123201): the most each column holds, in
 * half days and in minutes, which carries everything left.
 */
const noLimitInOldColumns = { days: 999.5, minutes: 2147483647 } as const;

/** `cap` as the old cap columns hold it, in `unit`: no limit as the most they hold. */
export const oldColumnsCap = (cap: Cap, unit: Unit): number | null =>
  cap !== unlimited
    ? cap
    : unit === "hours"
      ? noLimitInOldColumns.minutes
      : noLimitInOldColumns.days;

/** A cap as the old cap columns hold it, in `unit`, read back: their most is no limit. */
export const capFromOldColumns = (cap: number | null, unit: Unit): Cap =>
  cap !== null &&
  cap ===
    (unit === "hours" ? noLimitInOldColumns.minutes : noLimitInOldColumns.days)
    ? unlimited
    : cap;

/** A Tier part as it's stored, its amounts in its Carry-over's unit. */
export interface TierPart {
  tier: TierNumber;
  /** The Tier's cap, as the rule has it whole: null carries nothing. */
  cap: Cap;
  /**
   * The cap as pro-rated for the Worker's year (ADR 0088), which holds its
   * days: missing where it wasn't worked out, as for a part the server a
   * deploy behind wrote.
   */
  proRatedCap?: Cap;
  expiryMonths: number | null;
  /** The last day its days may be used: none for good. */
  useBy: string | null;
  days: number;
  /** When the Worker was reminded its days are about to lapse, an ISO timestamp. */
  remindedAt: string | null;
}

/**
 * The Tier parts of the Carry-overs with `ids`, by Carry-over, each in
 * Tier order, its amounts in its unit: minutes in hours.
 */
export async function readTierParts(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<Map<string, TierPart[]>> {
  const rows =
    ids.length === 0
      ? []
      : await db
          .selectFrom("carryOverTierParts")
          .selectAll()
          .where("carryOverId", "=", sql<string>`any(${[...ids]}::text[])`)
          .orderBy("carryOverId")
          .orderBy("tier")
          .execute();
  return groupedBy(
    rows,
    ({ carryOverId }) => carryOverId,
    (row): TierPart => ({
      tier: row.tier,
      cap: row.noLimit
        ? unlimited
        : amountFromColumns(row.unit, row.cap, row.capMinutes),
      ...proRatedCapOf(row),
      expiryMonths: row.expiryMonths,
      useBy: row.useBy,
      days: amountFromColumns(row.unit, row.days, row.minutes)!,
      remindedAt: row.remindedAt === null ? null : row.remindedAt.toISOString(),
    }),
  );
}

/** A stored part's cap as pro-rated, where it has one: no limit as its whole cap. */
function proRatedCapOf(row: {
  unit: string;
  noLimit: boolean;
  proRatedCap: string | null;
  proRatedCapMinutes: number | null;
}): { proRatedCap?: Cap } {
  if (row.noLimit) return { proRatedCap: unlimited };
  const cap = amountFromColumns(
    row.unit,
    row.proRatedCap,
    row.proRatedCapMinutes,
  );
  return cap === null ? {} : { proRatedCap: cap };
}

/**
 * Writes, in `trx`, the Tier parts of the Carry-over with `carryOverId`
 * into the year starting on `anchor`, by `rule` in `unit`, stored whole,
 * each with its cap as `proRated` cuts it: its first Tier holding the
 * `days` carried, none for a deficit, and a second, where the rule has
 * one, its `second` days. Each keeps its reminded mark, which reminding
 * writes. Resolves to the parts as they're stored.
 */
export async function writeTierParts(
  trx: Transaction<DB>,
  carryOverId: string,
  {
    unit,
    rule,
    proRated,
    anchor,
    days,
    second = 0,
  }: {
    unit: DayUnit;
    rule: CarryOverRule;
    proRated: CarryOverRule;
    anchor: string;
    days: number;
    second?: number;
  },
): Promise<TierPart[]> {
  const parts: TierPart[] = [];
  for (const [index, { cap: tierCap, expiryMonths }] of rule.tiers.entries()) {
    const part = {
      tier: (index + 1) as TierNumber,
      cap: tierCap,
      proRatedCap: proRated.tiers[index]!.cap,
      expiryMonths,
      useBy: expiryDateOf(anchor, expiryMonths),
      days: Math.max(index === 0 ? days : second, 0),
    };
    const cap = part.cap === unlimited ? null : part.cap;
    const proRatedCap =
      part.proRatedCap === unlimited ? null : part.proRatedCap;
    const amounts = {
      unit,
      cap: inDaysColumn(unit, cap),
      capMinutes: inMinutesColumn(unit, cap),
      proRatedCap: inDaysColumn(unit, proRatedCap),
      proRatedCapMinutes: inMinutesColumn(unit, proRatedCap),
      noLimit: part.cap === unlimited,
      expiryMonths: part.expiryMonths,
      useBy: part.useBy,
      days: inDaysColumn(unit, part.days),
      minutes: inMinutesColumn(unit, part.days),
    };
    const { remindedAt } = await trx
      .insertInto("carryOverTierParts")
      .values({ carryOverId, tier: part.tier, ...amounts })
      .onConflict((oc) =>
        oc.columns(["carryOverId", "tier"]).doUpdateSet(amounts),
      )
      .returning("remindedAt")
      .executeTakeFirstOrThrow();
    parts.push({
      ...part,
      remindedAt: remindedAt === null ? null : remindedAt.toISOString(),
    });
  }
  return parts;
}
