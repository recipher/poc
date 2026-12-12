// What `npm run announce` does (ADR 0045): announces every Worker again, so
// a Copy of Workers made after one last changed, such as Entities' (ADR
// 0064), can be filled. The script, `db/announce-script.ts`, connects and
// finds the Bus.
import { newId, SYSTEM } from "@poc/db";
import {
  workerAnnouncedDetailType,
  type WorkerAnnouncedEvent,
  workerSource,
} from "@poc/events";
import { PublishError, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { toWorkerRecord, writtenColumns } from "./workers.server.ts";

/** At most this many Events to a `publish`, as PutEvents takes. */
const batchSize = 10;

/**
 * Publishes one `Worker announced` to `publisher` for each Worker, Archived
 * ones included, whole and at its current `version`, with its Pay group, by
 * System, each with a new Event id. It writes nothing, and the Apps that
 * keep a Copy apply it with `applyToCopy`, so it's safe to run again.
 *
 * It publishes 10 at a time, in id order. A batch that's refused, in part
 * or whole, doesn't stop the rest: once every batch has been tried, it
 * throws a `PublishError` naming every refused Event, and running it again
 * announces them. Any other error stops it at once. It returns how many it
 * announced.
 */
export async function announceWorkers(
  db: Kysely<DB>,
  publisher: Publisher<WorkerAnnouncedEvent>,
): Promise<number> {
  const workers = await db
    .selectFrom("workers")
    .select(writtenColumns)
    .orderBy("id")
    .execute();
  const events: WorkerAnnouncedEvent[] = workers.map((worker) => ({
    source: workerSource,
    detailType: workerAnnouncedDetailType,
    detail: { id: newId(), by: SYSTEM, worker: toWorkerRecord(worker) },
  }));
  const refused: string[] = [];
  const reasons: string[] = [];
  for (let start = 0; start < events.length; start += batchSize) {
    try {
      await publisher.publish(events.slice(start, start + batchSize));
    } catch (error) {
      if (!(error instanceof PublishError)) throw error;
      refused.push(...error.refused);
      reasons.push(error.message);
    }
  }
  if (refused.length > 0) throw new PublishError(refused, reasons);
  return events.length;
}
