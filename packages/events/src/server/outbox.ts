import type { ColumnType, Kysely } from "kysely";

import type { Event } from "../index.ts";
import { PublishError, type Publisher } from "./publisher.ts";

/**
 * An App's `outbox` table, as its migration creates it: Events its writes
 * committed and that haven't been published yet.
 */
export interface OutboxTable {
  /** The Event's id, `detail.id`: a ULID, so ids sort oldest first. */
  id: string;
  source: string;
  detailType: string;
  detail: ColumnType<unknown, string, string>;
  createdAt: ColumnType<Date, Date | string | undefined, Date | string>;
}

interface OutboxDatabase {
  outbox: OutboxTable;
}

/**
 * An App's database, or a transaction on it, with an `outbox` table whatever
 * else it holds. Kysely can't infer a generic database type through a
 * `Transaction`, so it takes any and the outbox is typed inside.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WithOutbox = Kysely<any>;

/** PutEvents takes at most 10 entries. */
const BATCH = 10;

/**
 * Adds `event` to the outbox, in the write's own transaction `trx`, so it
 * commits with the write or not at all.
 */
export async function addToOutbox(
  trx: WithOutbox,
  event: Event,
): Promise<void> {
  await outbox(trx)
    .insertInto("outbox")
    .values({
      id: event.detail.id,
      source: event.source,
      detailType: event.detailType,
      detail: JSON.stringify(event.detail),
    })
    .execute();
}

/**
 * Publishes everything in the outbox, oldest first, in batches of 10, and
 * deletes each Event once the publisher has accepted it. Each batch's rows
 * are locked while they're published, and a drain skips rows another has
 * locked, so two drains never publish the same row at once. Throws the
 * publisher's error once it has deleted what was accepted, leaving the rest
 * for a later drain.
 */
export async function drainOutbox(
  db: WithOutbox,
  publisher: Publisher,
): Promise<void> {
  for (;;) {
    const { taken, error } = await outbox(db)
      .transaction()
      .execute(async (trx) => {
        const rows = await trx
          .selectFrom("outbox")
          .select(["id", "source", "detailType", "detail"])
          .orderBy("id")
          .limit(BATCH)
          .forUpdate()
          .skipLocked()
          .execute();
        if (rows.length === 0) return { taken: 0 };

        let refused: string[] = [];
        let error: unknown;
        try {
          await publisher.publish(
            rows.map(
              ({ source, detailType, detail }) =>
                ({ source, detailType, detail }) as Event,
            ),
          );
        } catch (caught) {
          error = caught;
          refused =
            caught instanceof PublishError
              ? caught.refused
              : rows.map((row) => row.id);
        }

        const accepted = rows
          .map((row) => row.id)
          .filter((id) => !refused.includes(id));
        if (accepted.length > 0) {
          await trx.deleteFrom("outbox").where("id", "in", accepted).execute();
        }
        return { taken: rows.length, error };
      });

    if (error) throw error;
    if (taken < BATCH) return;
  }
}

/** How long a write waits for its drain before carrying on. */
const DRAIN_TIMEOUT_MS = 2000;

/**
 * Drains the outbox after a write commits, for the write's own request to
 * await. A failed drain, or one still going after `timeoutMs`, is logged and
 * never fails the write: its Events stay in the outbox for the next drain or
 * the sweep.
 */
export async function drainAfterWrite(
  db: WithOutbox,
  publisher: Publisher,
  { timeoutMs = DRAIN_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<void> {
  const drain = drainOutbox(db, publisher).then(
    () => "drained" as const,
    (error: unknown) => {
      console.error(
        "Couldn't publish the outbox after a write; the sweep will.",
        error,
      );
      return "failed" as const;
    },
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<"slow">((resolve) => {
    timer = setTimeout(() => resolve("slow"), timeoutMs);
  });
  const outcome = await Promise.race([drain, slow]);
  clearTimeout(timer);
  if (outcome === "slow") {
    console.error(
      `The outbox's drain took over ${timeoutMs} ms; the write carries on, and the sweep will publish what it leaves.`,
    );
  }
}

/** The outbox, typed whatever else the App's database holds. */
function outbox(db: WithOutbox): Kysely<OutboxDatabase> {
  return db;
}
