/**
 * Adjustments to an Occasion (ADR 0103): an Administrator's amount in the
 * unit it fixed, whatever its Type counts by now, with a reason the Worker
 * reads. Insert-only, never of its Deadline: no Change, no Event.
 */
import { newId, type Author, type Result } from "@poc/db";
import { writeThenDrain } from "@poc/events/server";
import type { ExpressionOrFactory, Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { OccasionAdjustment, WhatFor } from "../lib/occasions.ts";
import type { OccasionUnit } from "../lib/policies.ts";
import { ulid } from "../lib/ulid.ts";
import { heldInMinutes, partsOfOne } from "../lib/unit-facts.ts";
import {
  lockedOccasion,
  occasionAdjustmentColumns,
  occasionAdjustmentOf,
} from "./occasions.server.ts";

/** An Adjustment to make to one of a Worker's Occasions. */
export interface NewOccasionAdjustment {
  workerId: string;
  occasionId: string;
  /**
   * Signed, never 0, in the unit the Occasion fixed: halves of Working
   * days, whole calendar days for weeks, whole minutes for hours.
   */
  amount: number;
  reason: string;
}

/**
 * What making an Adjustment to an Occasion did: made it, or refused it,
 * because its amount is 0 or isn't whole in the Occasion's unit
 * (`notWhole`), it has no reason (`noReason`), Time holds no such Worker in
 * use, not Archived (`workerNotFound`), they have no such Occasion
 * (`occasionNotFound`), or it has no fixed amount (`noFixedAmount`).
 */
export type AddOccasionAdjustmentResult = Result<
  OccasionAdjustment,
  | "notWhole"
  | "noReason"
  | "workerNotFound"
  | "occasionNotFound"
  | "noFixedAmount"
>;

/**
 * Makes `input`'s Adjustment, by `author`, under a lock on the Occasion.
 * Refused as `AddOccasionAdjustmentResult` says. The caller asks first that
 * they're an Administrator.
 */
export async function addOccasionAdjustment(
  db: Kysely<DB>,
  author: Author,
  input: NewOccasionAdjustment,
): Promise<AddOccasionAdjustmentResult> {
  const { workerId, occasionId, amount } = input;
  if (amount === 0 || !Number.isInteger(amount * 2)) {
    return { ok: false, failure: "notWhole" };
  }
  const reason = input.reason.trim();
  if (reason === "") return { ok: false, failure: "noReason" };
  if (!ulid.test(workerId)) return { ok: false, failure: "workerNotFound" };
  return writeThenDrain(db, undefined, async (trx) => {
    const worker = await trx
      .selectFrom("workerCopies")
      .select("id")
      .where("id", "=", workerId)
      .where("archived", "=", false)
      .executeTakeFirst();
    if (!worker) return { ok: false, failure: "workerNotFound" };
    const occasion = await lockedOccasion(trx, {
      id: occasionId,
      workerId,
    });
    if (!occasion) return { ok: false, failure: "occasionNotFound" };
    const { setting } = occasion;
    const { unit, gives } = setting;
    if (gives.allowance === null) {
      return { ok: false, failure: "noFixedAmount" };
    }
    if (!Number.isInteger(amount * partsOfOne(unit))) {
      return { ok: false, failure: "notWhole" };
    }
    const row = await trx
      .insertInto("occasionAdjustments")
      .values({
        id: newId(),
        occasionId,
        unit,
        ...(heldInMinutes(unit)
          ? { amountMinutes: amount }
          : { amount: String(amount) }),
        reason,
        madeBy: author,
      })
      .returning(occasionAdjustmentColumns)
      .executeTakeFirstOrThrow();
    return { ok: true, value: occasionAdjustmentOf(row) };
  });
}

/** An Adjustment to an Occasion, with whose, its Type, what it's for and its unit. */
export type MadeOccasionAdjustment = OccasionAdjustment & {
  workerId: string;
  workerName: string;
  typeName: string;
  occasion: WhatFor;
  unit: OccasionUnit;
};

/**
 * The newest `limit` Adjustments to Occasions of the Workers whose ids
 * `workers` has, newest first.
 */
export async function madeOccasionAdjustments(
  db: Kysely<DB>,
  workers: readonly string[] | ExpressionOrFactory<DB, "occasions", string>,
  limit: number,
): Promise<MadeOccasionAdjustment[]> {
  const rows = await db
    .selectFrom("occasionAdjustments")
    .innerJoin("occasions", "occasions.id", "occasionAdjustments.occasionId")
    .innerJoin("workerCopies", "workerCopies.id", "occasions.workerId")
    .innerJoin("types", "types.id", "occasions.typeId")
    .select(occasionAdjustmentColumns)
    .select([
      "occasions.workerId",
      "occasions.date",
      "occasions.caseName",
      "occasions.unit",
      "workerCopies.name as workerName",
      "types.name as typeName",
    ])
    .where("occasions.workerId", "in", workers)
    .orderBy("occasionAdjustments.madeAt", "desc")
    .orderBy("occasionAdjustments.id", "desc")
    .limit(limit)
    .execute();
  return rows.map((row) => ({
    ...occasionAdjustmentOf(row),
    workerId: row.workerId,
    workerName: row.workerName,
    typeName: row.typeName,
    occasion: {
      date: row.date,
      ...(row.caseName !== null && { caseName: row.caseName }),
    },
    unit: row.unit,
  }));
}
