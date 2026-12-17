// What `npm run announce` does (ADR 0045): announces every Type again, so a
// Copy of them made after one last changed can be filled. The script,
// `db/announce-script.ts`, connects and finds the Bus.
import { newId, SYSTEM } from "@poc/db";
import {
  type TimeTypeAnnouncedEvent,
  timeSource,
  timeTypeAnnouncedDetailType,
} from "@poc/events";
import { publishInBatches, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { typeRecordOf, writtenTypeColumns } from "./types-data.server.ts";

/**
 * Publishes to `publisher` one `Type announced` for each Type, Archived
 * ones included, each whole as its Events carry it and at its current
 * `version`, by System, with a new Event id. It reads them all at one
 * moment, and writes nothing: no `version`, Change or outbox row, so it's
 * safe to run again. Policies and Adjustments are never announced.
 *
 * It publishes 10 at a time, in id order. A batch that's refused, in part
 * or whole, doesn't stop the rest: once every batch has been tried, it
 * throws a `PublishError` naming every refused Event, and running it again
 * announces them. Any other error stops it at once. It returns how many it
 * announced.
 */
export async function announceTime(
  db: Kysely<DB>,
  publisher: Publisher<TimeTypeAnnouncedEvent>,
): Promise<number> {
  const types = await db
    .selectFrom("types")
    .select(writtenTypeColumns)
    .orderBy("id")
    .execute();
  const events = types.map((row): TimeTypeAnnouncedEvent => ({
    source: timeSource,
    detailType: timeTypeAnnouncedDetailType,
    detail: { id: newId(), by: SYSTEM, type: typeRecordOf(row) },
  }));
  await publishInBatches(publisher, events);
  return events.length;
}
