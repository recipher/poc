// What a Counterparty's own person has to delete: each Misdelivery of ours
// that they downloaded, until they confirm it (ADR 0115). Everything here
// reaches an outsider's browser, so it never says what it held, or why.
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { FileKind } from "../lib/file-kinds.ts";
import {
  type CopiesAnswer,
  copiesLeft,
  copyHolders,
} from "./deleting-copies.server.ts";
import type { OwnCounterparty } from "./own-side.server.ts";
import { isWith } from "./own-transfers.server.ts";
import { snapshot } from "./snapshot.server.ts";
import { transferRows } from "./transfer-reads.server.ts";

/** One Misdelivery the User has copies of. */
export interface OwnCopies {
  /** The Transfer's id. */
  id: string;
  /** Which of the User's Counterparties it was sent to. */
  counterparty: OwnCounterparty;
  /** Its Operations team's name now, or `null` when it has none. */
  operationsTeam: string | null;
  sentAt: Date;
  /** Each of its files that they downloaded, and when last. */
  files: { id: string; kind: FileKind; downloadedAt: Date }[];
  /** That they can't confirm, and why, if they've said so. */
  answer: CopiesAnswer | null;
  /** Whether it was Erased, so that nothing clears what they write now. */
  erased: boolean;
}

/**
 * The Misdeliveries to `own`, the User's Counterparties, that `userId`
 * downloaded and hasn't confirmed they deleted, the latest first. Give it
 * only what `listOwnCounterparties` answers.
 */
export async function listOwnCopies(
  db: Kysely<DB>,
  own: readonly OwnCounterparty[],
  userId: string,
): Promise<OwnCopies[]> {
  if (own.length === 0) return [];
  return snapshot(db, async (trx) => {
    const rows = await transferRows(trx)
      .where("transfers.direction", "=", "out")
      .where(isWith(own))
      .where("transfers.id", "in", copiesLeft(trx, userId))
      .orderBy("transfers.sentAt", "desc")
      .orderBy("transfers.id", "desc")
      .execute();
    const ids = rows.map(({ id }) => id);
    if (ids.length === 0) return [];
    const holders = await copyHolders(trx, ids);
    const files = await trx
      .selectFrom("downloads")
      .innerJoin("transferFiles", "transferFiles.id", "downloads.fileId")
      .select((eb) => [
        "transferFiles.id",
        "transferFiles.transferId",
        "transferFiles.kind",
        eb.fn.max("downloads.at").as("downloadedAt"),
      ])
      .where("transferFiles.transferId", "in", ids)
      .where("downloads.userId", "=", userId)
      .where("downloads.side", "=", "counterparty")
      .groupBy("transferFiles.id")
      .orderBy("transferFiles.position")
      .execute();
    return rows.map((row) => ({
      id: row.id,
      counterparty: own.find(
        ({ type, id }) =>
          type === row.counterpartyType && id === row.counterpartyId,
      )!,
      operationsTeam: row.operationsTeamName,
      sentAt: row.sentAt,
      files: files
        .filter(({ transferId }) => transferId === row.id)
        .map(({ id, kind, downloadedAt }) => ({ id, kind, downloadedAt })),
      answer: holders.get(row.id)!.find(({ person }) => person.id === userId)!
        .answer,
      erased: row.status === "erased",
    }));
  });
}
