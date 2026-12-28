// What's written to a File request, each in a transaction that writes its
// Change too (ADR 0114). Answering one writes nothing to it.
import { type Author, newId } from "@poc/db";
import { addChange } from "@poc/history";
import type { Selectable, Transaction, Updateable } from "kysely";

import type { DB, FileRequests } from "../../db/types.ts";
import type { AskRequest } from "../lib/file-requests.ts";

/** The record kind of a File request's Changes. Never rename it. */
export const fileRequestRecord = "file_request";

/** A File request as its History holds it, with its id and `version`. */
const fileRequestFields = (row: Selectable<FileRequests>) => ({
  id: row.id,
  version: row.version,
  status: row.status,
  counterpartyType: row.counterpartyType,
  counterpartyId: row.counterpartyId,
  legalEntityId: row.legalEntityId,
  operationsTeamId: row.operationsTeamId,
  title: row.title,
  kinds: row.kinds,
  dueOn: row.dueOn,
});

/** Makes one, Open, asked by `author`, and its first Change: its id. */
export async function openFileRequest(
  trx: Transaction<DB>,
  author: Author,
  request: AskRequest,
  { id = newId(), askedAt = new Date() }: { id?: string; askedAt?: Date } = {},
): Promise<string> {
  const row = await trx
    .insertInto("fileRequests")
    .values({
      id,
      version: 1,
      counterpartyType: request.counterparty.type,
      counterpartyId: request.counterparty.id,
      legalEntityId: request.legalEntityId,
      operationsTeamId: request.operationsTeamId,
      title: request.title,
      kinds: request.kinds,
      dueOn: request.dueOn,
      status: "open",
      askedBy: author,
      askedAt,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: fileRequestRecord,
    kind: "added",
    by: author,
    before: null,
    after: fileRequestFields(row),
  });
  return row.id;
}

/** Locks the File request `id` until `trx` ends, and reads it. */
export const lockFileRequest = (
  trx: Transaction<DB>,
  id: string,
): Promise<Selectable<FileRequests> | undefined> =>
  trx
    .selectFrom("fileRequests")
    .selectAll()
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();

/** Sets `set` on a locked File request, with the Change that says so. */
export async function changeFileRequest(
  trx: Transaction<DB>,
  by: Author,
  before: Selectable<FileRequests>,
  set: Pick<
    Updateable<FileRequests>,
    "title" | "kinds" | "dueOn" | "status" | "closedAt"
  >,
): Promise<void> {
  const after = await trx
    .updateTable("fileRequests")
    .set({ ...set, version: before.version + 1 })
    .where("id", "=", before.id)
    .returningAll()
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: fileRequestRecord,
    kind: "edited",
    by,
    before: fileRequestFields(before),
    after: fileRequestFields(after),
  });
}
