// The moves a Transfer makes from one Transfer status to the next, each in a
// transaction that writes its Change too (ADR 0114). A move from one that
// exists must lock its row first, so that two can't both win.
import { type Author, newId } from "@poc/db";
import { addChange } from "@poc/history";
import type { Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { expiryDateOf, type FileKind } from "../lib/file-kinds.ts";
import type { CounterpartyRef, TransferDirection } from "../lib/transfers.ts";
import type { StoredFile } from "./file-storage.server.ts";
import { transferFields, transferRecord } from "./transfer-history.server.ts";

/** A Transfer about to be sent, with its files, which have all arrived. */
export interface NewTransfer {
  direction: TransferDirection;
  counterparty: CounterpartyRef;
  /** The Legal Entity it's about, or the Operations team it's given instead. */
  legalEntityId?: string;
  operationsTeamId?: string;
  title: string;
  message: string | null;
  files: readonly [NewFile, ...NewFile[]];
}

export interface NewFile extends StoredFile {
  name: string;
  kind: FileKind;
}

/**
 * Nothing to Checking: makes `transfer`, sent by `author` now, and its first
 * Change. Resolves to its id. Its expiry date is fixed here, so a later
 * change of period leaves it alone (ADR 0113).
 */
export async function startChecking(
  trx: Transaction<DB>,
  author: Author,
  transfer: NewTransfer,
): Promise<string> {
  const { counterparty, files } = transfer;
  const sentAt = new Date();
  const [first, ...rest] = files;
  const row = await trx
    .insertInto("transfers")
    .values({
      id: newId(),
      version: 1,
      direction: transfer.direction,
      counterpartyType: counterparty.type,
      counterpartyId: counterparty.id,
      legalEntityId: transfer.legalEntityId,
      operationsTeamId: transfer.operationsTeamId,
      title: transfer.title,
      message: transfer.message,
      status: "checking",
      expiresOn: expiryDateOf(
        [first.kind, ...rest.map(({ kind }) => kind)],
        sentAt,
      ),
      sentBy: author,
      sentAt,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  await trx
    .insertInto("transferFiles")
    .values(
      files.map(({ key, name, kind, format, size, sha256 }, position) => ({
        id: newId(),
        transferId: row.id,
        position,
        name,
        kind,
        format,
        size,
        sha256,
        storageKey: key,
      })),
    )
    .execute();
  await addChange(trx, {
    record: transferRecord,
    kind: "added",
    by: author,
    before: null,
    after: transferFields(row, [...files]),
  });
  return row.id;
}
