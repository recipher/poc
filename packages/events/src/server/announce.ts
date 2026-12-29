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
 * Runs `write` in one transaction on `db`, then drains the outbox once it
 * commits if anything added an Event in that transaction. If `db` is already
 * a transaction, `write` joins it and draining (plus `beforePublishing`) is
 * left to the outer caller.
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
