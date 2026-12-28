// What the scanner has said of each file, and what that makes of a Transfer.
// Kept by the file's key, since a scan starts as a file arrives and may end
// before anyone presses Send.
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import {
  type FileRefusal,
  type ScanResult,
  scanResults,
} from "../lib/transfers.ts";
import type { ScanAnswer } from "./guardduty.server.ts";
import type { RefusedFile } from "./transfer-status.server.ts";

/** A file as its scans have left it. */
export interface ScannedFile {
  id: string;
  storageKey: string;
  /** The scanner's worst answer, or null while it has given none. */
  result: ScanResult | null;
  malware: string | null;
}

/** A Transfer's files, in order, with what the scanner has said of each. */
export function readScans(
  db: Kysely<DB>,
  transferId: string,
): Promise<ScannedFile[]> {
  return db
    .selectFrom("transferFiles")
    .leftJoin("fileScans", "fileScans.storageKey", "transferFiles.storageKey")
    .select([
      "transferFiles.id",
      "transferFiles.storageKey",
      "fileScans.result",
      "fileScans.malware",
    ])
    .where("transferId", "=", transferId)
    .orderBy("position")
    .execute();
}

/**
 * Keeps an answer, unless a worse one is held: so a repeat, or an older
 * answer that comes late, changes nothing. Resolves to the result now held.
 */
export async function keepAnswer(
  trx: Transaction<DB>,
  { key, result, malware }: Pick<ScanAnswer, "key" | "result" | "malware">,
): Promise<ScanResult> {
  await trx
    .insertInto("fileScans")
    .values({ storageKey: key })
    .onConflict((oc) => oc.doNothing())
    .execute();
  const held = await trx
    .selectFrom("fileScans")
    .select("result")
    .where("storageKey", "=", key)
    .forUpdate()
    .executeTakeFirstOrThrow();
  if (held.result && rank(held.result) >= rank(result)) return held.result;
  await trx
    .updateTable("fileScans")
    .set({ result, malware })
    .where("storageKey", "=", key)
    .execute();
  return result;
}

const rank = (result: ScanResult) => scanResults.indexOf(result);

/**
 * Asks for the file `key` to be scanned once more, by `scanAgain`, unless
 * it has been already. If asking fails, it still may be.
 */
export async function askAgain(
  db: Kysely<DB>,
  key: string,
  askedAgainAt: Date,
  scanAgain: (key: string) => Promise<void>,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const asked = await trx
      .insertInto("fileScans")
      .values({ storageKey: key, askedAgainAt })
      .onConflict((oc) =>
        oc
          .column("storageKey")
          .doUpdateSet({ askedAgainAt })
          .where("fileScans.askedAgainAt", "is", null),
      )
      .returning("storageKey")
      .executeTakeFirst();
    if (asked) await scanAgain(key);
  });
}

/** The refusals the scanner's answers are, by result. */
const refusalOf: Partial<Record<ScanResult, FileRefusal>> = {
  infected: "infected",
  password: "password",
  unreadable: "unreadable",
};

/** The files of `scans` the scanner gave a reason to refuse. */
export const refusedByScan = (scans: readonly ScannedFile[]): RefusedFile[] =>
  scans.flatMap(({ id, result, malware }) => {
    const refusal = result && refusalOf[result];
    return refusal ? [{ id, refusal, malware }] : [];
  });

/** Those it has given no answer about: none at all, or that it failed. */
export const unanswered = (scans: readonly ScannedFile[]): ScannedFile[] =>
  scans.filter(({ result }) => result === null || result === "failed");
