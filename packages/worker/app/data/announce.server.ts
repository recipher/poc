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
import { publishInBatches, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { toWorkerRecord, writtenColumns } from "./workers.server.ts";

/**
 * Publishes one `Worker announced` to `publisher` for each Worker, Archived
 * ones included, whole and at its current `version`, with its Pay group, by
 * System, each with a new Event id. It writes nothing, and the Apps that
 * keep a Copy apply it with `applyToCopy`, so it's safe to run again.
 *
 * It publishes them in id order with `publishInBatches`, so throws a
 * `PublishError` naming every refused Event once it has tried them all,
 * and running it again announces them. It returns how many it announced.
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
  await publishInBatches(publisher, events);
  return events.length;
}
