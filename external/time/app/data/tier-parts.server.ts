import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { tierUseByAfter } from "../lib/carry-overs.ts";
import type { LeaveYearEnding } from "../lib/leave-year.ts";
import { groupedBy } from "../lib/grouped.ts";
import {
  type Cap,
  type CarryOverRule,
  type LeaveYearUnit,
  type TierNumber,
  unlimited,
} from "../lib/policies.ts";
import {
  amountFromColumns,
  inDaysColumn,
  inMinutesColumn,
} from "./unit-columns.server.ts";

export interface TierPart {
  tier: TierNumber;
  cap: Cap;
  /**
   * The cap as pro-rated for the Worker's year (ADR 0088), which holds its
   * days: missing where it wasn't worked out, as for a part the server a
   * deploy behind wrote.
   */
  proRatedCap?: Cap;
  expiryMonths: number | null;
  useBy: string | null;
  days: number;
  /** When the Worker was reminded its days are about to lapse, an ISO timestamp. */
  remindedAt: string | null;
}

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
  unit: LeaveYearUnit;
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
 * out of `leaveYear`, by `rule` in `unit`, stored whole,
 * each with its cap as `proRated` cuts it: its first Tier holding the
 * `days` carried, none for a deficit, and a second, where the rule has
 * one, its `second` days. Each keeps its reminded mark, which reminding
 * writes, and its use-by date is the one `leaveYear` gives it, or the one it
 * has in `keepsDatesOf`, where given. Resolves to the parts as they're stored.
 */
export async function writeTierParts(
  trx: Transaction<DB>,
  carryOverId: string,
  {
    unit,
    rule,
    proRated,
    leaveYear,
    keepsDatesOf = [],
    days,
    second = 0,
  }: {
    unit: LeaveYearUnit;
    rule: CarryOverRule;
    proRated: CarryOverRule;
    leaveYear: LeaveYearEnding;
    keepsDatesOf?: readonly TierPart[];
    days: number;
    second?: number;
  },
): Promise<TierPart[]> {
  const parts: TierPart[] = [];
  for (const [index, { cap: tierCap, expiryMonths }] of rule.tiers.entries()) {
    const kept = keepsDatesOf.find(({ tier }) => tier === index + 1);
    const part = {
      tier: (index + 1) as TierNumber,
      cap: tierCap,
      proRatedCap: proRated.tiers[index]!.cap,
      expiryMonths,
      useBy: kept ? kept.useBy : tierUseByAfter(leaveYear, expiryMonths),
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
