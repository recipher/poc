import { addChange, type NewChange } from "@poc/history";
import type { Kysely, Transaction } from "kysely";

import type { BusEvent, OwningAppEvent } from "../index.ts";
import { addToOutbox, announcedIn, drainAfterWrite } from "./outbox.ts";
import type { Publisher } from "./publisher.ts";

/**
 * What a write did: `result` for its caller and, for a real change, the
 * Event that announces it and the Change it makes to its record's History.
 * A write that changes nothing leaves `announce` and `change` out.
 */
export interface Announced<R> {
  result: R;
  announce?: OwningAppEvent;
  /** The Change, as `addChange` takes it. */
  change?: NewChange;
  /**
   * Events the write announces besides its Change's, added to the outbox
   * as they are, after `announce`: an `Email change requested`, which is no
   * Change (ADR 0042), whether or not the write changed its record.
   */
  alsoAnnounce?: OwningAppEvent[];
}

interface PublishingOptions {
  /**
   * Runs once the write is in, before the drain, for what its Events'
   * receivers count on being done when they hear them, such as the write's
   * tuples reaching FGA. It mustn't throw.
   */
  beforePublishing?: () => Promise<void>;
}

/**
 * Runs `write` in one transaction on `db`, then, once it commits, drains the
 * outbox to `publisher` (`drainAfterWrite`, which never throws) if anything
 * added an Event to it in that transaction (`addToOutbox`,
 * `recordAndAnnounce`), however deep. A write that adds none doesn't drain,
 * and one that fails takes its Events with it. Resolves to what `write` does.
 *
 * If `db` is a transaction already, `write` joins it, and publishing, with
 * `beforePublishing`, is left to whatever opened it. With no `publisher`,
 * its Events stay in the outbox.
 */
export async function writeThenDrain<
  DB,
  R,
  E extends BusEvent = OwningAppEvent,
>(
  db: Kysely<DB> | Transaction<DB>,
  publisher: Publisher<E> | undefined,
  write: (trx: Transaction<DB>) => Promise<R>,
  { beforePublishing }: PublishingOptions = {},
): Promise<R> {
  if (db.isTransaction) return write(db as Transaction<DB>);
  const { result, announced } = await db.transaction().execute(async (trx) => {
    const result = await write(trx);
    return { result, announced: announcedIn(trx) };
  });
  await beforePublishing?.();
  if (announced && publisher) await drainAfterWrite(db, publisher);
  return result;
}

/**
 * Adds `change` to its record's History (`addChange`) and `event`, which
 * announces it, to the outbox, in the write's own transaction `trx`. The
 * Event carries the Change's `before`, the changed fields' old values,
 * unless it has none, as for an `added` Change (ADR 0019).
 */
export async function recordAndAnnounce(
  // As `addToOutbox` takes it.
  trx: Parameters<typeof addToOutbox>[0],
  change: NewChange,
  event: BusEvent,
): Promise<void> {
  const before = await addChange(trx, change);
  await addToOutbox(
    trx,
    before
      ? ({ ...event, detail: { ...event.detail, before } } as BusEvent)
      : event,
  );
}

/**
 * `writeThenDrain` for a write that says what it did in what it gives back:
 * its Change and the Events that announce it are added in its transaction,
 * after it, and it resolves to the write's `result`.
 */
export async function writeAndAnnounce<DB, R>(
  db: Kysely<DB>,
  publisher: Publisher,
  write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  options?: PublishingOptions,
): Promise<R> {
  return writeThenDrain(
    db,
    publisher,
    async (trx) => {
      const { result, announce, change, alsoAnnounce } = await write(trx);
      if (change && announce) await recordAndAnnounce(trx, change, announce);
      else if (change) await addChange(trx, change);
      else if (announce) await addToOutbox(trx, announce);
      for (const event of alsoAnnounce ?? []) await addToOutbox(trx, event);
      return result;
    },
    options,
  );
}
