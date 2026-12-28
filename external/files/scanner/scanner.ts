// The stand-in scanner (ADR 0112): GuardDuty, and the queue its answers come
// through, everywhere but a deployed stage. It finds each Transfer that's
// Checking, scans its files, tags them as GuardDuty does, and calls Files'
// real handler with the message GuardDuty would send.
import {
  GetObjectCommand,
  PutObjectTaggingCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { FilesEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import { checkMessage, type CheckingTimes } from "../app/data/checks.server.ts";
import { deletedAtOnce } from "../app/data/deleting-files.server.ts";
import type { StorageLink } from "../app/data/file-storage.server.ts";
import { scanTag } from "../app/data/guardduty.server.ts";
import { scanResultsHandler } from "../app/data/scan-results.server.ts";
import { storedFiles } from "../app/data/stored-files.server.ts";
import type { DB } from "../db/types.ts";
import { scannerUserAgent } from "../storage/constants.ts";
import { answerFor } from "./answers.ts";
import { guardDutyMessage } from "./guardduty-message.ts";

const second = 1000;

/** The waits of `sst dev` and Isolation. */
export const devTimes: CheckingTimes = {
  minimum: 10 * second,
  secondScan: 30 * second,
  refusal: 60 * second,
};

/** e2e's. */
export const e2eTimes: CheckingTimes = {
  minimum: 2 * second,
  secondScan: 5 * second,
  refusal: 10 * second,
};

export interface ScannerOptions {
  db: Kysely<DB>;
  /** The local container's bucket. */
  storage: StorageLink;
  lister: UserLister;
  /** Where what it does to a Transfer is announced. */
  publisher: Publisher<FilesEvent>;
  times: CheckingTimes;
  /** How often it looks for Transfers, in milliseconds. */
  every?: number;
  /** Told what went wrong. It carries on whatever it is. */
  log?: (message: string) => void;
}

/** Starts a scanner, and answers how to stop it. */
export function startScanner({
  db,
  storage,
  lister,
  publisher,
  times,
  every = 500,
  log = console.error,
}: ScannerOptions): { stop(): Promise<void> } {
  const s3 = new S3Client({
    region: storage.region,
    credentials: storage.credentials,
    endpoint: storage.endpoint,
    forcePathStyle: true,
    // What lets it read a file that isn't clean.
    customUserAgent: scannerUserAgent,
  });
  /** The Transfers it's seeing through Checking. */
  const following = new Set<string>();
  const timers = new Set<NodeJS.Timeout>();
  const running = new Set<Promise<void>>();
  let stopped = false;
  let complaint: string | undefined;

  /** Logs `error`, unless it's what went wrong last time too. */
  function complain(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (message === complaint) return;
    complaint = message;
    log(`The stand-in scanner: ${message}`);
  }

  /** Runs `act` in `delay` milliseconds, unless stopped by then. */
  function later(
    delay: number,
    act: () => Promise<void>,
    failed: (error: unknown) => void,
  ) {
    if (stopped) return;
    const timer = setTimeout(() => {
      timers.delete(timer);
      const run = act()
        .catch(failed)
        .finally(() => running.delete(run));
      running.add(run);
    }, delay);
    timers.add(timer);
  }

  /** As `later`, about one Transfer: failing has it picked up afresh. */
  const laterFor = (id: string, delay: number, act: () => Promise<void>) =>
    later(delay, act, (error) => {
      complain(error);
      following.delete(id);
    });

  const handle = scanResultsHandler({
    db,
    files: storedFiles(storage),
    lister,
    checks: {
      schedule: async (id, delay) =>
        laterFor(id, delay, () => handle(checkMessage(id))),
    },
    scanAgain: async (key) => later(0, () => scan(key, 1), complain),
    publisher,
    times,
  });

  /** Scans the file `key`, for the first time or the second. */
  async function scan(key: string, turn: 0 | 1): Promise<void> {
    const file = { Bucket: storage.bucket, Key: key };
    const { Body } = await s3.send(new GetObjectCommand(file));
    const answer = answerFor(
      Buffer.from(await Body!.transformToByteArray()),
      turn,
    );
    if (!answer) return;
    await s3.send(
      new PutObjectTaggingCommand({
        ...file,
        Tagging: { TagSet: [{ Key: scanTag, Value: answer.status }] },
      }),
    );
    await handle(guardDutyMessage({ bucket: storage.bucket, key }, answer));
  }

  /** Starts on each Transfer that's Checking, once. */
  async function look(): Promise<void> {
    const files = await db
      .selectFrom("transfers")
      .innerJoin("transferFiles", "transferFiles.transferId", "transfers.id")
      .leftJoin("fileScans", "fileScans.storageKey", "transferFiles.storageKey")
      .select(["transferId", "transferFiles.storageKey", "askedAgainAt"])
      .where("status", "=", "checking")
      .execute();
    complaint = undefined;
    const found = files.filter(({ transferId }) => !following.has(transferId));
    for (const { transferId, storageKey, askedAgainAt } of found) {
      if (!following.has(transferId)) {
        following.add(transferId);
        laterFor(transferId, 0, () => handle(checkMessage(transferId)));
      }
      later(0, () => scan(storageKey, askedAgainAt ? 1 : 0), complain);
    }
  }

  /**
   * Has the files deleted of each Transfer that ended with them left, as the
   * check that a recall asks for does on a deployed stage.
   */
  async function deleteLeft(): Promise<void> {
    const left = await db
      .selectFrom("transfers")
      .select("id")
      .where("status", "in", deletedAtOnce)
      .where("filesDeletedAt", "is", null)
      .execute();
    for (const { id } of left) await handle(checkMessage(id));
  }

  function lookAgain() {
    later(
      every,
      async () => {
        try {
          await look();
          await deleteLeft();
        } finally {
          lookAgain();
        }
      },
      complain,
    );
  }
  lookAgain();

  return {
    async stop() {
      stopped = true;
      for (const timer of timers) clearTimeout(timer);
      while (running.size > 0) await Promise.all(running);
      s3.destroy();
    },
  };
}
