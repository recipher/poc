// An Administrator's extensions of a part of a Carry-over's use-by date
// (ADR 0088), as Austria's Karenz needs: read beside the Carry-over, its
// parts' dates worked out with them (`withExtensions`), and made from
// the Carry-overs view's Adjust. Insert-only, as Adjustments are.
import { type Author, newId } from "@poc/db";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { CarryOverExtension } from "../lib/carry-overs.ts";

/** What an extension is of: a Tier's part, or another part by its id. */
export type ExtendedPart = { tier: 1 | 2 } | { partId: string };

/** An extension to make: of a Worker's Carry-over of a Type, one part's. */
export interface NewExtension {
  workerId: string;
  typeId: string;
  carryOverId: string;
  part: ExtendedPart;
  /** Signed calendar days, never 0. */
  days: number;
  reason: string;
}

/** Why an extension wasn't made. */
export type ExtensionFailure =
  | "nothing"
  | "noReason"
  | "notFound"
  | "noUseBy"
  | "yearClosed"
  | "beforeFixed";

/**
 * The extensions of the Carry-overs with `ids`, by Carry-over, oldest
 * first.
 */
export async function readExtensions(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<Map<string, CarryOverExtension[]>> {
  const byCarryOver = new Map<string, CarryOverExtension[]>();
  if (ids.length === 0) return byCarryOver;
  const rows = await db
    .selectFrom("carryOverExtensions")
    .selectAll()
    .where("carryOverId", "=", sql<string>`any(${[...ids]}::text[])`)
    .orderBy("madeAt")
    .orderBy("id")
    .execute();
  for (const row of rows) {
    const extension: CarryOverExtension = {
      id: row.id,
      tier: row.tier,
      partId: row.partId,
      days: row.extensionDays,
      reason: row.reason,
      madeAt: row.madeAt.toISOString(),
      madeBy: row.madeBy,
    };
    byCarryOver.set(row.carryOverId, [
      ...(byCarryOver.get(row.carryOverId) ?? []),
      extension,
    ]);
  }
  return byCarryOver;
}

/**
 * Extends, as `author`, a part of a Worker's Carry-over's use-by date, as
 * `input` says: refused with no days or reason, for a Carry-over or part
 * not theirs, a part kept for good, a Carry-over counting in a Leave year
 * that has ended (its next Carry-over is fixed), or where the extensions
 * would bring it before the date the Carry-over fixed.
 */
export async function extendCarryOver(
  db: Kysely<DB>,
  author: Author,
  input: NewExtension,
): Promise<{ ok: true } | { ok: false; failure: ExtensionFailure }> {
  const reason = input.reason.trim();
  if (!Number.isInteger(input.days) || input.days === 0) {
    return { ok: false, failure: "nothing" };
  }
  if (reason === "") return { ok: false, failure: "noReason" };
  return db.transaction().execute(async (trx) => {
    const carryOver = await trx
      .selectFrom("carryOvers")
      .innerJoin("workerCopies", "workerCopies.id", "carryOvers.workerId")
      .select(["carryOvers.id", "carryOvers.anchor"])
      .where("carryOvers.id", "=", input.carryOverId)
      .where("carryOvers.workerId", "=", input.workerId)
      .where("carryOvers.typeId", "=", input.typeId)
      .where("workerCopies.archived", "=", false)
      .forUpdate("carryOvers")
      .executeTakeFirst();
    if (!carryOver) return { ok: false, failure: "notFound" };
    const closed = await trx
      .selectFrom("carryOvers")
      .select("id")
      .where("workerId", "=", input.workerId)
      .where("typeId", "=", input.typeId)
      .where("yearFirstDay", "<=", carryOver.anchor)
      .where("yearLastDay", ">=", carryOver.anchor)
      .executeTakeFirst();
    if (closed) return { ok: false, failure: "yearClosed" };
    const { part } = input;
    const stored =
      "tier" in part
        ? await trx
            .selectFrom("carryOverTierParts")
            .select("useBy")
            .where("carryOverId", "=", carryOver.id)
            .where("tier", "=", part.tier)
            .executeTakeFirst()
        : await trx
            .selectFrom("carryOverProtectedDays")
            .select("useBy")
            .where("carryOverId", "=", carryOver.id)
            .where("id", "=", part.partId)
            .executeTakeFirst();
    if (!stored) return { ok: false, failure: "notFound" };
    if (stored.useBy === null) return { ok: false, failure: "noUseBy" };
    const before = await trx
      .selectFrom("carryOverExtensions")
      .select((eb) => eb.fn.sum<string | null>("extensionDays").as("days"))
      .where("carryOverId", "=", carryOver.id)
      .where((eb) =>
        "tier" in part
          ? eb("tier", "=", part.tier)
          : eb("partId", "=", part.partId),
      )
      .executeTakeFirstOrThrow();
    if (Number(before.days ?? 0) + input.days < 0) {
      return { ok: false, failure: "beforeFixed" };
    }
    await trx
      .insertInto("carryOverExtensions")
      .values({
        id: newId(),
        carryOverId: carryOver.id,
        tier: "tier" in part ? part.tier : null,
        partId: "tier" in part ? null : part.partId,
        extensionDays: input.days,
        reason,
        madeBy: author,
      })
      .execute();
    return { ok: true };
  });
}
