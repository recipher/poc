// A Carry-over's Tier parts (ADR 0088): its days carried by the ordinary
// rule, a part per Tier of the rule it was fixed by, each with the Tier's
// cap and expiry, its use-by date, the days it kept and its reminded mark
// (which reminding reads and writes).
// A deficit fills no part. The Carry-over's own `cap`, `expiry_months`,
// `days` and `reminded_at` are still written beside them, for the server a
// deploy behind (ADR 0012).
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { expiryDateOf } from "../lib/carry-overs.ts";
import { type CarryOverRule, type DayUnit, tiersOf } from "../lib/policies.ts";

/** A Tier part as it's stored, its amounts in its Carry-over's unit. */
export interface TierPart {
  /** Which of the rule's Tiers, 1 first. */
  tier: number;
  /** The Tier's cap, as the rule has it whole: null carries nothing. */
  cap: number | null;
  expiryMonths: number | null;
  /** The last day its days may be used: none for good. */
  useBy: string | null;
  days: number;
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
  const parts = new Map<string, TierPart[]>();
  for (const row of rows) {
    const inHours = row.unit === "hours";
    const part: TierPart = {
      tier: row.tier,
      cap: inHours ? row.capMinutes : row.cap === null ? null : Number(row.cap),
      expiryMonths: row.expiryMonths,
      useBy: row.useBy,
      days: inHours ? row.minutes! : Number(row.days),
    };
    parts.set(row.carryOverId, [...(parts.get(row.carryOverId) ?? []), part]);
  }
  return parts;
}

/**
 * Writes, in `trx`, the Tier parts of the Carry-over with `carryOverId`
 * into the year starting on `anchor`, by `rule` in `unit`: its one Tier
 * holding the `days` carried, none for a deficit. Each keeps its reminded
 * mark, which reminding writes. Resolves to the parts as they're stored.
 */
export async function writeTierParts(
  trx: Transaction<DB>,
  carryOverId: string,
  {
    unit,
    rule,
    anchor,
    days,
  }: {
    unit: DayUnit;
    rule: CarryOverRule;
    anchor: string;
    days: number;
  },
): Promise<TierPart[]> {
  const inHours = unit === "hours";
  const parts = tiersOf(rule).map(({ cap, expiryMonths }, index): TierPart => ({
    tier: index + 1,
    cap,
    expiryMonths,
    useBy: expiryDateOf(anchor, expiryMonths),
    days: Math.max(days, 0),
  }));
  for (const part of parts) {
    const amounts = {
      unit,
      cap: inHours || part.cap === null ? null : String(part.cap),
      capMinutes: inHours ? part.cap : null,
      expiryMonths: part.expiryMonths,
      useBy: part.useBy,
      days: inHours ? null : String(part.days),
      minutes: inHours ? part.days : null,
    };
    await trx
      .insertInto("carryOverTierParts")
      .values({ carryOverId, tier: part.tier, ...amounts })
      .onConflict((oc) =>
        oc.columns(["carryOverId", "tier"]).doUpdateSet(amounts),
      )
      .execute();
  }
  return parts;
}
