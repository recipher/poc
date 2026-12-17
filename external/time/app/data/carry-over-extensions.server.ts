// An Administrator's extensions of a part of a Carry-over's use-by date
// (ADR 0088), as Austria's Karenz needs: read beside the Carry-over, its
// parts' dates worked out with them (`withExtensions`), and made from
// the Carry-overs view's Adjust. Insert-only, each held in the
// Carry-over's History.
import { type Author, newId } from "@poc/db";
import { addChange } from "@poc/history";
import { sql, type Kysely, type Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type CarryOverExtension,
  carryOverRecord,
} from "../lib/carry-overs.ts";
import type { TierNumber } from "../lib/policies.ts";
import { groupedBy } from "../lib/grouped.ts";

/**
 * What an extension is of, as its row names it: a Tier's part, or another
 * part by its id, the other null.
 */
export type ExtendedPart =
  | { tier: TierNumber; partId: null }
  | { tier: null; partId: string };

/**
 * The part `line` names, as the Adjust dialog sends it: `tier:1`,
 * `tier:2` or `part:<id>`; nothing for anything else.
 */
export function extendedPartOf(line: string): ExtendedPart | undefined {
  const [kind, id] = line.split(":");
  if (kind === "tier" && (id === "1" || id === "2")) {
    return { tier: Number(id) as TierNumber, partId: null };
  }
  if (kind === "part" && id) return { tier: null, partId: id };
  return undefined;
}

/** An extension to make: of a Worker's Carry-over of a Type, one part's. */
export interface NewExtension {
  workerId: string;
  typeId: string;
  carryOverId: string;
  part: ExtendedPart;
  /** Calendar days added to its date, more than none. */
  extensionDays: number;
  reason: string;
}

/** Why an extension wasn't made. */
export type ExtensionFailure =
  | "nothing"
  | "noReason"
  | "notFound"
  | "noUseBy"
  | "yearClosed";

/**
 * The extensions of the Carry-overs with `ids`, by Carry-over, oldest
 * first.
 */
export async function readExtensions(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<Map<string, CarryOverExtension[]>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectFrom("carryOverExtensions")
    .selectAll()
    .where("carryOverId", "=", sql<string>`any(${[...ids]}::text[])`)
    .orderBy("madeAt")
    .orderBy("id")
    .execute();
  return groupedBy(
    rows,
    ({ carryOverId }) => carryOverId,
    (row): CarryOverExtension => ({
      id: row.id,
      tier: row.tier as TierNumber | null,
      partId: row.partId,
      extensionDays: row.extensionDays,
      reason: row.reason,
      madeAt: row.madeAt.toISOString(),
      madeBy: row.madeBy,
    }),
  );
}

/**
 * The stored use-by date of `part` of the Carry-over with `carryOverId`,
 * without its extensions: none for good, or nothing where it isn't there.
 */
async function storedUseByOf(
  trx: Transaction<DB>,
  carryOverId: string,
  part: ExtendedPart,
): Promise<{ useBy: string | null } | undefined> {
  return part.tier !== null
    ? trx
        .selectFrom("carryOverTierParts")
        .select("useBy")
        .where("carryOverId", "=", carryOverId)
        .where("tier", "=", part.tier)
        .executeTakeFirst()
    : trx
        .selectFrom("carryOverProtectedDays")
        .select("useBy")
        .where("carryOverId", "=", carryOverId)
        .where("id", "=", part.partId)
        .executeTakeFirst();
}

/**
 * Clears `part`'s reminded mark, so it's reminded again before its new
 * date: Tier 1's on the Carry-over too, for the server a deploy behind.
 */
async function remindAgain(
  trx: Transaction<DB>,
  carryOverId: string,
  part: ExtendedPart,
) {
  if (part.tier === null) {
    await trx
      .updateTable("carryOverProtectedDays")
      .set({ remindedAt: null })
      .where("id", "=", part.partId)
      .execute();
    return;
  }
  await trx
    .updateTable("carryOverTierParts")
    .set({ remindedAt: null })
    .where("carryOverId", "=", carryOverId)
    .where("tier", "=", part.tier)
    .execute();
}

/** An extension as a Carry-over's Change holds it. */
const changeFieldOf = ({
  tier,
  partId,
  extensionDays,
  reason,
}: Pick<
  CarryOverExtension,
  "tier" | "partId" | "extensionDays" | "reason"
>) => ({ tier, partId, extensionDays, reason });

/**
 * Extends, as `author`, a part of a Worker's Carry-over's use-by date, as
 * `input` says: refused with no days or reason, for a Carry-over or part
 * not theirs, a part kept for good, or a Carry-over counting in a Leave
 * year that has ended (its next Carry-over is fixed). The part is
 * reminded again before its new date. Its Change, by `author` with the
 * reason, holds the Carry-over's extensions before and after.
 */
export async function extendCarryOver(
  db: Kysely<DB>,
  author: Author,
  input: NewExtension,
): Promise<{ ok: true } | { ok: false; failure: ExtensionFailure }> {
  const reason = input.reason.trim();
  if (!Number.isInteger(input.extensionDays) || input.extensionDays < 1) {
    return { ok: false, failure: "nothing" };
  }
  if (reason === "") return { ok: false, failure: "noReason" };
  return db.transaction().execute(async (trx) => {
    const carryOver = await trx
      .selectFrom("carryOvers")
      .innerJoin("workerCopies", "workerCopies.id", "carryOvers.workerId")
      .select(["carryOvers.id", "carryOvers.anchor", "carryOvers.version"])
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
    const stored = await storedUseByOf(trx, carryOver.id, part);
    if (!stored) return { ok: false, failure: "notFound" };
    if (stored.useBy === null) return { ok: false, failure: "noUseBy" };
    const before = (await readExtensions(trx, [carryOver.id])).get(
      carryOver.id,
    );
    const made = {
      id: newId(),
      carryOverId: carryOver.id,
      ...part,
      extensionDays: input.extensionDays,
      reason,
      madeBy: author,
    };
    await trx.insertInto("carryOverExtensions").values(made).execute();
    // Its version moves on with its Change. Tier 1's mark on the
    // Carry-over, which the server a deploy behind reads, goes with it.
    const { version } = await trx
      .updateTable("carryOvers")
      .set({
        version: sql<number>`version + 1`,
        ...(part.tier === 1 && { remindedAt: null }),
      })
      .where("id", "=", carryOver.id)
      .returning("version")
      .executeTakeFirstOrThrow();
    await remindAgain(trx, carryOver.id, part);
    const extensions = (before ?? []).map(changeFieldOf);
    await addChange(trx, {
      record: carryOverRecord,
      kind: "edited",
      by: author,
      reason,
      before: { id: carryOver.id, version: carryOver.version, extensions },
      after: {
        id: carryOver.id,
        version,
        extensions: [...extensions, changeFieldOf(made)],
      },
    });
    return { ok: true };
  });
}
