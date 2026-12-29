import type { Author } from "@poc/db";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  offCycleKeyOf,
  regularCycleOf,
  supplementaryCycleKeyOf,
} from "../lib/schedules/schedule-keys.ts";

import {
  discardEveryDraft,
  discardReasons,
} from "./schedule-records.server.ts";

/**
 * Takes the row locks of the Pay groups `payGroupIds`, in id order, so an
 * archive never deadlocks with a Generation, then discards every one of
 * their Drafts, of every Cycle and Off-cycle, by `author`, in `trx`, each
 * with a `discarded` Change saying its Pay group, or with `legalEntity`
 * its Legal Entity, was Archived. Their Supplementary cycles and
 * Off-cycles stay as they were, so
 * Restoring the Pay group brings each back so. A Generation or approval
 * waiting on a lock then finds it Archived.
 */
export async function discardDraftsOnArchive(
  trx: Transaction<DB>,
  author: Author,
  payGroupIds: readonly string[],
  { legalEntity = false }: { legalEntity?: boolean } = {},
) {
  if (payGroupIds.length === 0) return;
  const locked = await trx
    .selectFrom("payGroups")
    .select("id")
    .where("id", "in", payGroupIds)
    .orderBy("id")
    .forUpdate()
    .execute();
  const supplementary = await trx
    .selectFrom("supplementaryCycles")
    .select(["id", "payGroupId"])
    .where("payGroupId", "in", payGroupIds)
    .orderBy("createdAt")
    .orderBy("id")
    .execute();
  const offCycles = await trx
    .selectFrom("offCycles")
    .select(["id", "payGroupId"])
    .where("payGroupId", "in", payGroupIds)
    .orderBy("createdAt")
    .orderBy("id")
    .execute();
  const reason = legalEntity
    ? discardReasons.legalEntityArchived
    : discardReasons.payGroupArchived;
  for (const { id } of locked) {
    for (const cycle of [
      regularCycleOf(id),
      ...supplementary
        .filter(({ payGroupId }) => payGroupId === id)
        .map((cycle) => supplementaryCycleKeyOf(id, cycle.id)),
      ...offCycles
        .filter(({ payGroupId }) => payGroupId === id)
        .map((offCycle) => offCycleKeyOf(id, offCycle.id)),
    ]) {
      await discardEveryDraft(trx, author, cycle, reason);
    }
  }
}

export interface DraftCount {
  drafts: number;
  cycles: number;
}

export async function draftCountsOf(
  db: Kysely<DB>,
  legalEntityId: string,
): Promise<Record<string, DraftCount>> {
  const rows = await db
    .selectFrom("schedules")
    .innerJoin("payGroups", "payGroups.id", "schedules.payGroupId")
    .select([
      "schedules.payGroupId",
      "schedules.supplementaryCycleId",
      "schedules.offCycleId",
    ])
    .select((eb) => eb.fn.countAll<string>().as("drafts"))
    .where("payGroups.legalEntityId", "=", legalEntityId)
    .where("schedules.state", "=", "draft")
    .groupBy([
      "schedules.payGroupId",
      "schedules.supplementaryCycleId",
      "schedules.offCycleId",
    ])
    .execute();
  const counts: Record<string, DraftCount> = {};
  for (const { payGroupId, drafts } of rows) {
    const count = (counts[payGroupId] ??= { drafts: 0, cycles: 0 });
    count.drafts += Number(drafts);
    count.cycles += 1;
  }
  return counts;
}

export async function cycleDraftCountsOf(
  db: Kysely<DB>,
  legalEntityId: string,
): Promise<Record<string, number>> {
  const rows = await db
    .selectFrom("schedules")
    .innerJoin("payGroups", "payGroups.id", "schedules.payGroupId")
    .select("schedules.supplementaryCycleId")
    .select((eb) => eb.fn.countAll<string>().as("drafts"))
    .where("payGroups.legalEntityId", "=", legalEntityId)
    .where("schedules.state", "=", "draft")
    .where("schedules.supplementaryCycleId", "is not", null)
    .groupBy("schedules.supplementaryCycleId")
    .execute();
  return Object.fromEntries(
    rows.map(({ supplementaryCycleId, drafts }) => [
      supplementaryCycleId!,
      Number(drafts),
    ]),
  );
}
