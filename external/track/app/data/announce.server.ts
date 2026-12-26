// What `npm run announce` does (ADR 0045): announces every Pay run again,
// so a Copy of Pay runs made after one last changed, such as Home's, can be
// filled. The script, `db/announce-script.ts`, connects and finds the Bus.
import { newId, SYSTEM } from "@poc/db";
import {
  type PayRunAnnouncedEvent,
  payRunAnnouncedDetailType,
  trackSource,
} from "@poc/events";
import { publishInBatches, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { payRunSnapshots } from "./pay-run-snapshot.server.ts";

/**
 * Publishes one `Pay run announced` to `publisher` for each Pay run,
 * Completed and Cancelled ones included, whole and at its current
 * `version`, by System, each with a new Event id. It reads them all at one
 * moment and writes nothing, and the Apps that keep a Copy apply it with
 * `applyToCopy`, so it's safe to run again.
 *
 * It publishes them in id order with `publishInBatches`, so throws a
 * `PublishError` naming every refused Event once it has tried them all,
 * and running it again announces them. It returns how many it announced.
 */
export async function announcePayRuns(
  db: Kysely<DB>,
  publisher: Publisher<PayRunAnnouncedEvent>,
): Promise<number> {
  const payRuns = await db
    .transaction()
    .setIsolationLevel("repeatable read")
    .execute((trx) => payRunSnapshots(trx));
  const events = payRuns.map((payRun): PayRunAnnouncedEvent => ({
    source: trackSource,
    detailType: payRunAnnouncedDetailType,
    detail: { id: newId(), by: SYSTEM, payRunId: payRun.id, payRun },
  }));
  await publishInBatches(publisher, events);
  return events.length;
}
