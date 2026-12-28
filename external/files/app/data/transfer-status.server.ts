// The moves a Transfer makes from one Transfer status to the next, each in a
// transaction that writes its Change too (ADR 0114), and its Event (ADR 0117).
// A move from one that exists must lock its row first, so that two can't both
// win.
import { type Author, newId, SYSTEM } from "@poc/db";
import type { TransferSummary } from "@poc/events";
import { addChange } from "@poc/history";
import type { Selectable, Transaction, Updateable } from "kysely";

import type { DB, TransferFiles, Transfers } from "../../db/types.ts";
import type { EraseRefusal } from "../lib/erasing.ts";
import { expiryDateOf, type FileKind } from "../lib/file-kinds.ts";
import {
  isMistake,
  type MistakeReason,
  type ReportAnswer,
} from "../lib/mistakes.ts";
import type { RecallReason } from "../lib/recalling.ts";
import type {
  CounterpartyRef,
  FileRefusal,
  TransferDirection,
  TransferStatus,
} from "../lib/transfers.ts";
import type { StoredFile } from "./file-storage.server.ts";
import {
  announceAvailable,
  announceErased,
  announceMisdelivery,
  announceRecalled,
  announceRefused,
  announceTransfer,
  announceTransferUpdated,
} from "./files-events.server.ts";
import type { TransferOpener } from "./openers.server.ts";
import { TeamMoved } from "./team-now.server.ts";
import { transferFields, transferRecord } from "./transfer-history.server.ts";
import { isSeenBy } from "./visibility.server.ts";

/** A Transfer about to be sent, with its files, which have all arrived. */
export interface NewTransfer {
  direction: TransferDirection;
  counterparty: CounterpartyRef;
  /** The Legal Entity it's about, or the Operations team it's given instead. */
  legalEntityId?: string;
  operationsTeamId?: string;
  /** The File request it answers, if any. */
  fileRequestId?: string;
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
      fileRequestId: transfer.fileRequestId,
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
  await announceTransferUpdated(trx, author, row);
  return row.id;
}

/** A Transfer whose row is locked, so that its status is this one's to move. */
export interface LockedTransfer {
  row: Selectable<Transfers>;
  files: Selectable<TransferFiles>[];
}

/**
 * Locks the Transfer `id` until `trx` ends, and reads it and its files, if
 * it's still `status`, when one is given. Undefined when there's none, or
 * another move got there first.
 */
export async function lockTransfer(
  trx: Transaction<DB>,
  id: string,
  status?: TransferStatus,
): Promise<LockedTransfer | undefined> {
  const row = await trx
    .selectFrom("transfers")
    .selectAll()
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();
  if (!row || (status && row.status !== status)) return undefined;
  const files = await trx
    .selectFrom("transferFiles")
    .selectAll()
    .where("transferId", "=", id)
    .orderBy("position")
    .execute();
  return { row, files };
}

/** Sets `set` on a locked Transfer, with the Change that says so. */
async function change(
  trx: Transaction<DB>,
  by: Author,
  { row, files }: LockedTransfer,
  set: Pick<
    Updateable<Transfers>,
    | "status"
    | "availableAt"
    | "operationsTeamId"
    | "message"
    | "recallReason"
    | "recallNote"
    | "reportedAt"
    | "misdeliveryAt"
    | "misdeliveryBy"
    | "misdeliveryReason"
    | "misdeliveryNote"
  >,
  filesAfter = files,
) {
  const after = await trx
    .updateTable("transfers")
    .set({ ...set, version: row.version + 1 })
    .where("id", "=", row.id)
    .returningAll()
    .executeTakeFirstOrThrow();
  await addChange(trx, {
    record: transferRecord,
    kind: "edited",
    by,
    before: transferFields(row, files),
    after: transferFields(after, filesAfter),
  });
  return after;
}

/** Checking to Available, keeping `openers`, who can open it from now on. */
export async function makeAvailable(
  trx: Transaction<DB>,
  transfer: LockedTransfer,
  openers: readonly TransferOpener[],
): Promise<void> {
  const after = await change(trx, SYSTEM, transfer, {
    status: "available",
    availableAt: new Date(),
  });
  await keepOpeners(trx, after, openers);
  await announceAvailable(trx, after.id);
}

/** Keeps who could open a Transfer as of the Change that made it `version`. */
async function keepOpeners(
  trx: Transaction<DB>,
  { id, version }: Selectable<Transfers>,
  openers: readonly TransferOpener[],
): Promise<void> {
  if (openers.length === 0) return;
  await trx
    .insertInto("transferOpeners")
    .values(openers.map((opener) => ({ ...opener, transferId: id, version })))
    .execute();
}

/**
 * Gives a Transfer with no Legal Entity to the Operations team `teamId`,
 * which sees it from now on in place of any it had. Its status stays. The team
 * isn't told of one it can't see yet: that comes once it's Available.
 */
export async function giveTeam(
  trx: Transaction<DB>,
  by: Author,
  transfer: LockedTransfer,
  teamId: string,
): Promise<void> {
  const after = await change(trx, by, transfer, { operationsTeamId: teamId });
  await (isSeenBy(after, "operations_team")
    ? announceTransfer(trx, by, after.id, "givenToTeam")
    : announceTransferUpdated(trx, by, after));
}

/** Why one file has its Transfer Refused. */
export interface RefusedFile {
  /** The file's own id. */
  id: string;
  refusal: FileRefusal;
  /** The malware's name, in an infected file. */
  malware: string | null;
}

/**
 * Checking to Refused, keeping why on each of `refused` and taking its
 * message away. Its files are for the caller to delete, once this commits.
 */
export async function refuse(
  trx: Transaction<DB>,
  transfer: LockedTransfer,
  refused: readonly RefusedFile[],
): Promise<void> {
  const reasons = new Map(refused.map((file) => [file.id, file]));
  for (const { id, refusal, malware } of refused) {
    await trx
      .updateTable("transferFiles")
      .set({ refusal, malware })
      .where("id", "=", id)
      .execute();
  }
  await change(
    trx,
    SYSTEM,
    transfer,
    { status: "refused", message: null },
    transfer.files.map((file) => ({ ...file, ...reasons.get(file.id) })),
  );
  await announceRefused(trx, transfer.row);
}

/**
 * Available to Expired, if the Transfer `id` still is and its last day was
 * before `today`, taking its message away: whether it was. Its files are for
 * the caller to delete, once this commits. It reads and writes only what
 * `files_retention` may, which is nothing of what was sent.
 */
export async function expire(
  trx: Transaction<DB>,
  id: string,
  today: string,
): Promise<boolean> {
  const row = await trx
    .selectFrom("transfers")
    .select(["version", "status", "fileRequestId"])
    .where("id", "=", id)
    .where("status", "=", "available")
    .where("expiresOn", "<", today)
    .forUpdate()
    .executeTakeFirst();
  if (!row) return false;
  const { fileRequestId, ...before } = row;
  const after = { status: "expired", version: row.version + 1 } as const;
  await trx
    .updateTable("transfers")
    .set({ ...after, message: null })
    .where("id", "=", id)
    .execute();
  await addChange(trx, {
    record: transferRecord,
    kind: "edited",
    by: SYSTEM,
    before: { id, ...before },
    after: { id, ...after },
  });
  await announceTransferUpdated(trx, SYSTEM, { id, fileRequestId });
  return true;
}

/**
 * Checking or Available to Recalled by `by`, for a reason, taking its
 * message away and keeping `openers`, who could open it until now. Once it
 * has been Available, a reason that's a mistake makes it a Misdelivery too,
 * and answers whoever Reported it. Its files are for the caller to delete,
 * once this commits.
 */
export async function recall(
  trx: Transaction<DB>,
  by: Author,
  transfer: LockedTransfer,
  { reason, note }: { reason: RecallReason; note: string | null },
  openers: readonly TransferOpener[],
): Promise<void> {
  const { availableAt } = transfer.row;
  const after = await change(trx, by, transfer, {
    status: "recalled",
    message: null,
    recallReason: reason,
    recallNote: note,
    ...(isMistake(reason) &&
      availableAt && {
        reportedAt: null,
        ...misdeliveredBy(by, reason),
      }),
  });
  await answerReport(trx, by, transfer, "mistake");
  await keepOpeners(trx, after, openers);
  // Its receiving side never learns of one recalled before that.
  if (!availableAt) return announceTransferUpdated(trx, by, after);
  await announceRecalled(
    trx,
    by,
    after,
    after.misdeliveryAt
      ? await announceMisdelivery(trx, by, after, openers)
      : [],
  );
}

const misdeliveredBy = (by: Author, reason: MistakeReason) => ({
  misdeliveryAt: new Date(),
  misdeliveryBy: by,
  misdeliveryReason: reason,
});

/**
 * Makes an Available or Expired Transfer Reported by `by`, who is on its
 * receiving side, keeping `openers`, who could open it until then. Its
 * status stays.
 */
export async function report(
  trx: Transaction<DB>,
  by: Author,
  transfer: LockedTransfer,
  note: string | null,
  openers: readonly TransferOpener[],
): Promise<void> {
  const reportedAt = new Date();
  const after = await change(trx, by, transfer, { reportedAt });
  await trx
    .insertInto("transferReports")
    .values({
      id: newId(),
      transferId: transfer.row.id,
      reportedBy: by,
      reportedAt,
      note,
    })
    .execute();
  await keepOpeners(trx, after, openers);
  await announceTransfer(trx, by, after.id, "reported");
}

/** No longer Reported, as `by`, on its sending side, says it was right. */
export async function sayRight(
  trx: Transaction<DB>,
  by: Author,
  transfer: LockedTransfer,
  note: string | null,
): Promise<void> {
  await change(trx, by, transfer, { reportedAt: null });
  await answerReport(trx, by, transfer, "right", note);
  await announceTransfer(trx, by, transfer.row.id, "reportAnswered");
}

/** Answers what's unanswered of what its receiving side has said, if any. */
async function answerReport(
  trx: Transaction<DB>,
  by: Author,
  { row }: LockedTransfer,
  answer: ReportAnswer,
  answerNote: string | null = null,
): Promise<void> {
  await trx
    .updateTable("transferReports")
    .set({ answer, answeredBy: by, answeredAt: new Date(), answerNote })
    .where("transferId", "=", row.id)
    .where("answer", "is", null)
    .execute();
}

/**
 * Makes a finished Transfer that was once Available a Misdelivery, as `by`,
 * on its sending side, says, keeping `openers`, who could open it until now.
 * Its status stays.
 */
export async function markMisdelivery(
  trx: Transaction<DB>,
  by: Author,
  transfer: LockedTransfer,
  { reason, note }: { reason: MistakeReason; note: string | null },
  openers: readonly TransferOpener[],
): Promise<void> {
  const after = await change(trx, by, transfer, {
    ...misdeliveredBy(by, reason),
    misdeliveryNote: note,
    reportedAt: null,
  });
  await answerReport(trx, by, transfer, "mistake");
  await keepOpeners(trx, after, openers);
  await announceMisdelivery(trx, by, after, openers);
}

/**
 * Any status to Erased by `by`, for a reason, taking away everything of what
 * was sent but in its History, which is the caller's to clear: why not, if it
 * wasn't. Its files are for the caller to delete, once this commits. It reads
 * and writes only what `files_erasure` may, so what its Event says of it is
 * the caller's to read first, at `version`: any later one may have moved it to
 * another team, so it throws, for `asTeamsMove` to start again.
 */
export async function erase(
  trx: Transaction<DB>,
  by: Author,
  id: string,
  reason: string,
  { about, version }: { about: TransferSummary; version: number },
): Promise<EraseRefusal | undefined> {
  const row = await trx
    .selectFrom("transfers")
    .select(["version", "status"])
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirst();
  if (!row) return "notPermitted";
  if (row.status === "erased") return "alreadyErased";
  if (row.version !== version) throw new TeamMoved(`${id} has changed since`);
  const after = { status: "erased", version: row.version + 1 } as const;
  await trx
    .updateTable("transfers")
    .set({
      ...after,
      title: null,
      message: null,
      recallNote: null,
      misdeliveryNote: null,
      eraseReason: reason,
      erasedFrom: row.status,
    })
    .where("id", "=", id)
    .execute();
  await trx
    .updateTable("transferFiles")
    // The hash too: it would prove that a copy, or a guess, is that file.
    .set({ name: null, sha256: null })
    .where("transferId", "=", id)
    .execute();
  // Who said what stays, without what they wrote, which may name someone.
  await trx
    .updateTable("transferReports")
    .set({ note: null, answerNote: null })
    .where("transferId", "=", id)
    .execute();
  await trx
    .updateTable("transferCopyAnswers")
    .set({ note: null })
    .where("transferId", "=", id)
    .execute();
  await trx
    .updateTable("transferCopySettlements")
    .set({ note: null })
    .where("transferId", "=", id)
    .execute();
  await addChange(trx, {
    record: transferRecord,
    kind: "edited",
    by,
    before: { id, ...row },
    after: { id, ...after },
  });
  await (row.status === "available"
    ? announceErased(trx, by, id, about)
    : announceTransferUpdated(trx, by, {
        id,
        fileRequestId: about.fileRequestId,
      }));
  return undefined;
}
