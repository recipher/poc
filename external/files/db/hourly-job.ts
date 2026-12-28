// `FilesHourlyJob`'s Lambda handler, as `files_retention`, at five past every
// hour (`infra/hourly-job.ts`), so just after each day ends in the UK, summer
// or winter: expires Transfers and deletes for good whatever has had its time
// (ADR 0113), then publishes, as `files_app`, what's in the outbox. While Files, or the suite, is under Maintenance (ADR 0048), it
// skips its run, and the first after Files reopens makes it up.
import { writerPaused } from "@poc/auth/maintenance";
import { type Connection, createDb } from "@poc/db";
import type { FilesEvent } from "@poc/events";
import { sweepHandler } from "@poc/events/server";
import type { Kysely } from "kysely";
import { Resource } from "sst";

import {
  clearAddresses,
  deleteAbandonedUploads,
  deleteFileRequestRecords,
  deleteLeftFiles,
  deleteTransferRecords,
  expireTransfers,
} from "../app/data/retention.server.ts";
import {
  storedFiles,
  type StoredFiles,
} from "../app/data/stored-files.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import { storageLink } from "../app/lib/storage.server.ts";
import type { DB } from "./types.ts";

export interface HourlyJobOptions {
  /** Files' `FilesRetentionDatabase` link, read on each run. */
  connection: () => Connection;
  /** The files in its bucket. */
  files: () => Pick<StoredFiles, "delete" | "uploadedBefore">;
  /**
   * Publishes what's in the outbox, which `files_retention` can't read. With
   * none, that waits for Files' next write.
   */
  publish?: () => Promise<void>;
  /** Whether Files' writers are paused: `writerPaused("files")`. */
  paused: () => Promise<boolean>;
  /** The clock. */
  now?: () => Date;
}

/** What a step of the run is given. */
interface Run extends Pick<HourlyJobOptions, "files" | "publish"> {
  db: Kysely<DB>;
  now: Date;
}

/**
 * What a run does, in order, each saying what it did for the log. Each must
 * be safe to run again, and make up a run that was missed.
 */
const steps: ((run: Run) => Promise<string>)[] = [
  async ({ db, now }) => `Expired ${await expireTransfers(db, now)} Transfers`,
  async ({ db, files, now }) =>
    `Deleted the files of ${await deleteLeftFiles(db, files(), now)} Transfers`,
  async ({ db, files, now }) =>
    `Deleted ${await deleteAbandonedUploads(db, files(), now)} abandoned uploads`,
  async ({ db, now }) =>
    `Cleared the network address and browser of ${await clearAddresses(db, now)} Downloads`,
  async ({ db, files, now }) =>
    `Deleted the records of ${await deleteTransferRecords(db, files(), now)} Transfers`,
  // After their answers.
  async ({ db, now }) =>
    `Deleted the records of ${await deleteFileRequestRecords(db, now)} File requests`,
  // Last, so that a page never waits a day for what the run did.
  async ({ publish }) => {
    if (!publish) return "Left the outbox for Files' next write";
    await publish();
    return "Published the outbox";
  },
];

/**
 * The job's run: unless paused, takes each step, whether or not another
 * failed, then throws the first failure, so that the run shows as failed.
 */
export function hourlyJob({
  connection,
  files,
  publish,
  paused,
  now = () => new Date(),
}: HourlyJobOptions): () => Promise<void> {
  return async () => {
    if (await paused()) {
      console.log("Skipped the hourly job: Files is under Maintenance.");
      return;
    }
    // A paused cluster takes about 15 s to resume.
    const db = createDb<DB>(connection(), {
      max: 1,
      connectionTimeoutMillis: 25_000,
    });
    const failures: unknown[] = [];
    try {
      const run = { db, files, publish, now: now() };
      for (const step of steps) {
        try {
          console.log(`${await step(run)}.`);
        } catch (error) {
          console.error(error);
          failures.push(error);
        }
      }
      if (failures.length > 0) throw failures[0];
    } finally {
      await db.destroy();
    }
  };
}

export const handler = hourlyJob({
  connection: () => Resource.FilesRetentionDatabase,
  files: () => storedFiles(storageLink()),
  publish: sweepHandler<FilesEvent>({
    connection: () => Resource.FilesDatabase,
    publisher,
  }),
  // Made once per container, so it keeps the switch's 30 s cache.
  paused: writerPaused("files"),
});
