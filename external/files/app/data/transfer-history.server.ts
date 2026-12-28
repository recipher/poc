// A Transfer's History (ADR 0114): its record kind, and what its Changes
// hold, so every move that adds one and every read agree.
import type { Selectable } from "kysely";

import type { TransferFiles, Transfers } from "../../db/types.ts";

/** The record kind of a Transfer's Changes. Never rename it. */
export const transferRecord = "transfer";

/**
 * A Transfer as its History holds it, with its id and `version`. Its message
 * is left out: an Administrator who isn't in its team reads its History, and
 * mustn't read that. So are the reason and note of a recall or Misdelivery,
 * which its receiving side mustn't, the notes of a report and its answer, and
 * an Erase's reason, which only our staff may: all that anyone typed is kept
 * where it can be cleared.
 */
export function transferFields(
  row: Omit<
    Selectable<Transfers>,
    | "message"
    | "sentAt"
    | "sentBy"
    | "availableAt"
    | "filesDeletedAt"
    | "recallReason"
    | "recallNote"
    | "misdeliveryBy"
    | "misdeliveryReason"
    | "misdeliveryNote"
    | "eraseReason"
    | "erasedFrom"
  >,
  files: (Pick<Selectable<TransferFiles>, "name" | "kind"> &
    Partial<Pick<Selectable<TransferFiles>, "refusal" | "malware">>)[],
) {
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    reported: row.reportedAt !== null,
    misdelivery: row.misdeliveryAt !== null,
    direction: row.direction,
    counterpartyType: row.counterpartyType,
    counterpartyId: row.counterpartyId,
    legalEntityId: row.legalEntityId,
    operationsTeamId: row.operationsTeamId,
    title: row.title,
    files: files.map(({ name, kind, refusal, malware }) => ({
      name,
      kind,
      // Only on a file that had it Refused.
      ...(refusal ? { refusal, malware } : {}),
    })),
    expiresOn: row.expiresOn,
    // Only on one that answers a File request.
    ...(row.fileRequestId ? { fileRequestId: row.fileRequestId } : {}),
  };
}
