// Checking (ADR 0112): what each message about a file or a Transfer being
// checked does. The scanner's answers and the delayed checks come through
// one queue, more than once and in any order, so each is worked out afresh
// from what's kept, and the Transfer's row is locked to move it.
import type { UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { FileFormat } from "../lib/file-formats.ts";
import { checkContents } from "../lib/file-check/check-contents.ts";
import type { FileRefusal } from "../lib/transfers.ts";
import {
  type CheckingTimes,
  checkMessage,
  type Checks,
  deployedTimes,
  isCheck,
} from "./checks.server.ts";
import {
  askAgain,
  keepAnswer,
  readScans,
  refusedByScan,
  type ScannedFile,
  unanswered,
} from "./file-scans.server.ts";
import {
  guardDutySource,
  readScanResult,
  type ScanAnswer,
  scanResultDetailType,
} from "./guardduty.server.ts";
import { transferOpeners, type TransferOpener } from "./openers.server.ts";
import type { StoredFiles } from "./stored-files.server.ts";
import {
  lockTransfer,
  makeAvailable,
  refuse,
  type RefusedFile,
} from "./transfer-status.server.ts";

/** A message as EventBridge puts it on the queue: the parts Files reads. */
export interface ScanMessage {
  source: string;
  "detail-type": string;
  detail: unknown;
}

/** A file the scanner found clean, for Files' own check to read. */
export interface CleanFile {
  id: string;
  name: string;
  format: FileFormat;
  /** In bytes. */
  size: number;
  storageKey: string;
}

/**
 * Files' own check of a file (ADR 0112): why it's refused, or undefined when
 * it isn't. Asked only once the scanner has found every file of a Transfer
 * clean, which is when storage lets a file be read, and just before it would
 * become Available. It may be asked of the same file twice. It throws when it
 * can't say, which it has to by the time `signal` aborts, to be tried again.
 */
export type OwnCheck = (
  file: CleanFile,
  signal: AbortSignal,
) => Promise<FileRefusal | undefined>;

/**
 * How long Files' own check of all of a Transfer's files may take, in
 * milliseconds. A run of the handler has to outlast it, or a Transfer that
 * takes longer would never be Refused.
 */
export const ownCheckLimit = 2 * 60 * 1000;

export interface ScanResultsOptions {
  db: Kysely<DB>;
  files: StoredFiles;
  /** Who can open a Transfer. */
  lister: UserLister;
  checks: Checks;
  /** Asks the scanner to scan the file `key` once more. */
  scanAgain: (key: string) => Promise<void>;
  /** Reads each file's contents, unless given. */
  ownCheck?: OwnCheck;
  /** A deployed stage's unless given. */
  times?: CheckingTimes;
  now?: () => Date;
}

/** A Transfer as each message finds it. */
interface CheckedTransfer {
  id: string;
  /** How long ago it was sent, in milliseconds. */
  age: number;
}

/**
 * The handler of every message about files being checked. What it throws is
 * for the queue to try again.
 */
export function scanResultsHandler({
  db,
  files,
  lister,
  checks,
  scanAgain,
  ownCheck = ({ storageKey, size, format }, signal) =>
    checkContents(
      { size, read: (start, end) => files.read(storageKey, start, end) },
      format,
      signal,
    ),
  times = deployedTimes,
  now = () => new Date(),
}: ScanResultsOptions): (message: ScanMessage) => Promise<void> {
  const ageOf = (sentAt: Date) => now().getTime() - sentAt.getTime();

  /** Acts on a delayed check. */
  async function check(transferId: string): Promise<void> {
    const transfer = await db
      .selectFrom("transfers")
      .select(["id", "status", "sentAt"])
      .where("id", "=", transferId)
      .executeTakeFirst();
    // Asked for as it was being sent, which then failed.
    if (!transfer) return;
    if (transfer.status !== "checking") return deleteRefused(transferId);
    const age = ageOf(transfer.sentAt);
    // The next is asked for first, so that failing now never leaves the
    // Transfer with nothing to end it.
    const next = [times.minimum, times.secondScan, times.refusal].find(
      (time) => time > age,
    );
    if (next !== undefined) await checks.schedule(transferId, next - age);
    await settle({ id: transferId, age });
    if (age >= times.secondScan && age < times.refusal) {
      await askAboutSilent(transferId);
    }
  }

  async function askAboutSilent(transferId: string): Promise<void> {
    const { status } = await db
      .selectFrom("transfers")
      .select("status")
      .where("id", "=", transferId)
      .executeTakeFirstOrThrow();
    if (status !== "checking") return;
    for (const { storageKey } of unanswered(await readScans(db, transferId))) {
      await askAgain(db, storageKey, now(), scanAgain);
    }
  }

  /** Acts on the scanner's answer about one file. */
  async function answered(answer: ScanAnswer): Promise<void> {
    if (answer.bucket !== files.bucket) {
      console.warn("Ignored a scan result about a file in another bucket");
      return;
    }
    const { transfer, result } = await db.transaction().execute(async (trx) => {
      // Locked, so that an answer is either counted by the move that ends
      // Checking or too late.
      const transfer = await trx
        .selectFrom("transfers")
        .innerJoin("transferFiles", "transferFiles.transferId", "transfers.id")
        .select(["transfers.id", "transfers.status", "transfers.sentAt"])
        .where("transferFiles.storageKey", "=", answer.key)
        .forUpdate("transfers")
        .executeTakeFirst();
      const late =
        transfer &&
        (transfer.status !== "checking" ||
          ageOf(transfer.sentAt) >= times.refusal);
      return {
        transfer,
        result: late ? undefined : await keepAnswer(trx, answer),
      };
    });
    if (result === "failed") {
      await askAgain(db, answer.key, now(), scanAgain);
    }
    if (!transfer) return;
    if (transfer.status === "checking") {
      await settle({ id: transfer.id, age: ageOf(transfer.sentAt) });
    } else {
      await deleteRefused(transfer.id);
    }
  }

  /** Ends a Transfer's Checking, if what's known of its files says how. */
  async function settle(transfer: CheckedTransfer): Promise<void> {
    if (transfer.age < times.minimum) return;
    const overdue = transfer.age >= times.refusal;
    const scans = await readScans(db, transfer.id);
    if (refusedByScan(scans).length === 0) {
      if (unanswered(scans).length === 0) {
        try {
          return await accept(transfer.id);
        } catch (error) {
          // Nothing waits past its time, whatever is failing.
          if (!overdue) throw error;
          console.error(
            `Refused Transfer ${transfer.id}: it couldn't be made Available in time`,
            error,
          );
          return end(transfer.id, unansweredRefusals(scans));
        }
      }
      if (!overdue) return;
    }
    await end(transfer.id, []);
  }

  /** Makes a Transfer whose files are all clean Available, if each passes. */
  async function accept(transferId: string): Promise<void> {
    const refused = await ownRefusals(transferId);
    if (refused.length > 0) return end(transferId, refused);
    // Asked before the row is locked, as FGA may take a while.
    const openers = await openersOf(transferId);
    await db.transaction().execute(async (trx) => {
      const locked = await lockTransfer(trx, transferId, "checking");
      if (!locked) return;
      // Its row was free until now, so an answer may have come since.
      const scans = await readScans(trx, transferId);
      if (scans.some(({ result }) => result !== "clean")) return;
      await makeAvailable(trx, locked, openers);
    });
    // A worse answer that came meanwhile settles it itself.
  }

  async function ownRefusals(transferId: string): Promise<RefusedFile[]> {
    const clean = await db
      .selectFrom("transferFiles")
      .select(["id", "name", "format", "size", "storageKey"])
      .where("transferId", "=", transferId)
      .orderBy("position")
      .execute();
    const signal = AbortSignal.timeout(ownCheckLimit);
    const refused: RefusedFile[] = [];
    for (const file of clean) {
      const refusal = await ownCheck(file, signal);
      if (refusal) refused.push({ id: file.id, refusal, malware: null });
    }
    return refused;
  }

  async function openersOf(transferId: string): Promise<TransferOpener[]> {
    const { teamId, counterpartyType, counterpartyId } = await db
      .selectFrom("transfers")
      .leftJoin(
        "legalEntityCopies",
        "legalEntityCopies.id",
        "transfers.legalEntityId",
      )
      .select((eb) => [
        "counterpartyType",
        "counterpartyId",
        eb.fn
          .coalesce(
            "legalEntityCopies.operationsTeamId",
            "transfers.operationsTeamId",
          )
          .as("teamId"),
      ])
      .where("transfers.id", "=", transferId)
      .executeTakeFirstOrThrow();
    return transferOpeners(db, lister, {
      teamId,
      counterparty: { type: counterpartyType, id: counterpartyId },
    });
  }

  /**
   * Refuses a Transfer for what the scanner says of its files, or else for
   * `others`, or else for those it hasn't answered about, and deletes every
   * file.
   */
  async function end(transferId: string, others: RefusedFile[]): Promise<void> {
    await db.transaction().execute(async (trx) => {
      const locked = await lockTransfer(trx, transferId, "checking");
      if (!locked) return;
      const scans = await readScans(trx, transferId);
      const refused = [
        refusedByScan(scans),
        others,
        unansweredRefusals(unanswered(scans)),
      ].find((each) => each.length > 0);
      if (refused) await refuse(trx, locked, refused);
    });
    await deleteRefused(transferId);
  }

  /** Deletes a Refused Transfer's files, unless they have been already. */
  async function deleteRefused(transferId: string): Promise<void> {
    const held = await db
      .selectFrom("transfers")
      .innerJoin("transferFiles", "transferFiles.transferId", "transfers.id")
      .select("storageKey")
      .where("transfers.id", "=", transferId)
      .where("status", "=", "refused")
      .where("filesDeletedAt", "is", null)
      .execute();
    if (held.length === 0) return;
    await files.delete(held.map(({ storageKey }) => storageKey));
    await db
      .updateTable("transfers")
      .set({ filesDeletedAt: now() })
      .where("id", "=", transferId)
      .execute();
  }

  return async (message) => {
    if (isCheck(message)) {
      const { detail } = message as ReturnType<typeof checkMessage>;
      return check(detail.transferId);
    }
    if (
      message.source !== guardDutySource ||
      message["detail-type"] !== scanResultDetailType
    ) {
      console.warn(
        `Acknowledged "${message["detail-type"]}" from ${message.source}: it isn't a scan result`,
      );
      return;
    }
    return answered(readScanResult(message.detail));
  };
}

const unansweredRefusals = (scans: readonly ScannedFile[]): RefusedFile[] =>
  scans.map(({ id }) => ({ id, refusal: "unanswered", malware: null }));
