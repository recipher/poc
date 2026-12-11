// What Archiving a Pay group or Legal Entity does to its Schedules (#546):
// it discards their Drafts, and leaves their Live and Superseded ones.
import type { Author } from "@poc/db";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  discardDrafts,
  discardReasons,
  listSchedulesIn,
} from "./schedule-records.server.ts";

/**
 * Takes the row locks of the Pay groups `payGroupIds`, in id order, so an
 * archive never deadlocks with a Generation, then discards every one of
 * their Drafts, by `author`, in `trx`, each with a `discarded` Change
 * saying its Pay group, or with `legalEntity` its Legal Entity, was
 * Archived. A Generation or approval waiting on a lock then finds it
 * Archived.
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
  for (const { id } of locked) {
    const drafts = (await listSchedulesIn(trx, id)).flatMap(
      ({ first, draft }) => (draft ? [{ first, ...draft }] : []),
    );
    await discardDrafts(
      trx,
      author,
      id,
      drafts,
      legalEntity
        ? discardReasons.legalEntityArchived
        : discardReasons.payGroupArchived,
    );
  }
}

/**
 * How many Drafts each of the Legal Entity `legalEntityId`'s Pay groups
 * has, by the Pay group's id: only those with any, for the Archive
 * dialogs.
 */
export async function draftCountsOf(
  db: Kysely<DB>,
  legalEntityId: string,
): Promise<Record<string, number>> {
  const rows = await db
    .selectFrom("schedules")
    .innerJoin("payGroups", "payGroups.id", "schedules.payGroupId")
    .select(["schedules.payGroupId"])
    .select((eb) => eb.fn.countAll<string>().as("drafts"))
    .where("payGroups.legalEntityId", "=", legalEntityId)
    .where("schedules.state", "=", "draft")
    .groupBy("schedules.payGroupId")
    .execute();
  return Object.fromEntries(
    rows.map(({ payGroupId, drafts }) => [payGroupId, Number(drafts)]),
  );
}
