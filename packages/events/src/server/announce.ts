import { addChange, type NewChange } from "@poc/history";
import type { Kysely, Transaction } from "kysely";

import type { OwningAppEvent } from "../index.ts";
import { addToOutbox, drainAfterWrite } from "./outbox.ts";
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

/**
 * Runs `write` in one transaction on `db`, adding its Change to the History
 * (`addChange`) and the Events it announces to the outbox in that
 * transaction, then, once it commits, drains the outbox to `publisher`
 * (`drainAfterWrite`, which never throws). The Event carries the Change's
 * `before`, the changed fields' old values, unless it has none, as for an
 * `added` Change (ADR 0019). A write that announces nothing doesn't drain,
 * and one that fails or rolls back records and announces nothing. Resolves
 * to the write's `result`.
 *
 * `beforePublishing` runs once the write is in, before the drain, for what
 * the Event's receivers count on being done when they hear it, such as the
 * write's tuples reaching FGA. It mustn't throw.
 */
export async function writeAndAnnounce<DB, R>(
  db: Kysely<DB>,
  publisher: Publisher,
  write: (trx: Transaction<DB>) => Promise<Announced<R>>,
  { beforePublishing }: { beforePublishing?: () => Promise<void> } = {},
): Promise<R> {
  const {
    result,
    announce,
    alsoAnnounce = [],
  } = await db.transaction().execute(async (trx) => {
    const outcome = await write(trx);
    const before = outcome.change ? await addChange(trx, outcome.change) : null;
    if (outcome.announce) {
      await addToOutbox(
        trx,
        before ? withBefore(outcome.announce, before) : outcome.announce,
      );
    }
    for (const event of outcome.alsoAnnounce ?? []) {
      await addToOutbox(trx, event);
    }
    return outcome;
  });
  await beforePublishing?.();
  if (announce || alsoAnnounce.length > 0) {
    await drainAfterWrite(db, publisher);
  }
  return result;
}

/** `event`, carrying the changed fields' `before`. */
function withBefore(
  event: OwningAppEvent,
  before: Record<string, unknown>,
): OwningAppEvent {
  return { ...event, detail: { ...event.detail, before } } as OwningAppEvent;
}
