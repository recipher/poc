import { sql, type ColumnType, type Kysely } from "kysely";

import type { BusEvent, OwningAppEvent } from "../index.ts";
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
 * How long a drain's transaction may sit idle, its rows locked, while it
 * waits on the publisher. If the drain never comes back (a Lambda frozen
 * mid-publish), Postgres ends the session after this, releasing the rows.
 */
const DRAIN_IDLE_LIMIT = "10s";

/** The transactions `addToOutbox` has added an Event in. */
const announcing = new WeakSet<WithOutbox>();

/** Whether `addToOutbox` has added an Event in `trx`, this very object. */
export function announcedIn(trx: WithOutbox): boolean {
  return announcing.has(trx);
}

/**
 * Adds `event` to the outbox, in the write's own transaction `trx`, so it
 * commits with the write or not at all. Usually an Event about a record, but
 * any Event on the Bus may go, such as Settings' `Email changed`.
 */
export async function addToOutbox(
  trx: WithOutbox,
  event: BusEvent,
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
  announcing.add(trx);
}

/**
 * Publishes everything in the outbox, oldest first, in batches of 10, and
 * deletes each Event once the publisher has accepted it. Each batch's rows
 * are locked while they're published, and a drain skips rows another has
 * locked, so two drains never publish the same row at once. Throws the
 * publisher's error once it has deleted what was accepted, leaving the rest
 * for a later drain.
 *
 * Aborting `signal` stops the drain: the batch being published rolls back,
 * so its rows are free for the next drain at once, and the drain throws the
 * signal's reason. Events already sent may go out again, as delivery allows.
 */
export async function drainOutbox<E extends BusEvent = OwningAppEvent>(
  db: WithOutbox,
  publisher: Publisher<E>,
  { signal }: { signal?: AbortSignal } = {},
): Promise<void> {
  for (;;) {
    signal?.throwIfAborted();
    const { taken, error } = await outbox(db)
      .transaction()
      .execute(async (trx) => {
        await sql`set local idle_in_transaction_session_timeout = ${sql.lit(DRAIN_IDLE_LIMIT)}`.execute(
          trx,
        );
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
          await abortable(
            publisher.publish(
              rows.map(
                ({ source, detailType, detail }) =>
                  ({ source, detailType, detail }) as E,
              ),
              { signal },
            ),
            signal,
          );
        } catch (caught) {
          // Rolls the batch back, unlocking its rows.
          if (signal?.aborted) throw signal.reason;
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

/** How long a timed-out drain is given to roll back. */
const ROLLBACK_TIMEOUT_MS = 500;

/**
 * Drains the outbox after a write commits, for the write's own request to
 * await. A failed drain, or one still going after `timeoutMs`, is logged and
 * never fails the write: its Events stay in the outbox for the next drain or
 * the sweep. A timed-out drain is aborted, and awaited while it rolls back,
 * so its rows are unlocked before the response goes and Lambda freezes.
 */
export async function drainAfterWrite<E extends BusEvent = OwningAppEvent>(
  db: WithOutbox,
  publisher: Publisher<E>,
  { timeoutMs = DRAIN_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<void> {
  const controller = new AbortController();
  const drain = drainOutbox(db, publisher, {
    signal: controller.signal,
  }).then(
    () => "drained" as const,
    (error: unknown) => {
      if (controller.signal.aborted) return "aborted" as const;
      console.error(
        "Couldn't publish the outbox after a write; the sweep will.",
        error,
      );
      return "failed" as const;
    },
  );
  const outcome = await Promise.race([drain, after(timeoutMs, "slow")]);
  if (outcome === "slow") {
    controller.abort(new Error("The outbox's drain timed out."));
    await Promise.race([drain, after(ROLLBACK_TIMEOUT_MS, "slow")]);
    console.error(
      `The outbox's drain took over ${timeoutMs} ms; the write carries on, and the sweep will publish what it leaves.`,
    );
  }
}

/** Resolves to `value` after `ms`, without keeping the process alive. */
function after<T>(ms: number, value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms).unref());
}

/** `promise`, or the signal's reason once it's aborted, whichever is first. */
function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason as Error);
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", abort);
    });
  });
}

/** The outbox, typed whatever else the App's database holds. */
function outbox(db: WithOutbox): Kysely<OutboxDatabase> {
  return db;
}
