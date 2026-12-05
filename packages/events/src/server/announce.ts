import type { Kysely, Transaction } from "kysely";

import type { Event } from "../index.ts";
import { addToOutbox, drainAfterWrite } from "./outbox.ts";
import type { Publisher } from "./publisher.ts";

/**
 * What a write did: `result` for its caller and, for a real change, the
 * Event that announces it. A write that changes nothing leaves `announce`
 * out.
 */
export interface Announced<R> {
  result: R;
  announce?: Event;
}

/**
 * Runs `write` in one transaction on `db`, adding the Event it announces to
 * the outbox in that transaction, then, once it commits, drains the outbox
 * to `publisher` (`drainAfterWrite`, which never throws). A write that
 * announces nothing doesn't drain, and one that fails or rolls back
 * announces nothing. Resolves to the write's `result`.
 */
export async function writeAndAnnounce<DB, R>(
  db: Kysely<DB>,
  publisher: Publisher,
  write: (trx: Transaction<DB>) => Promise<Announced<R>>,
): Promise<R> {
  const { result, announce } = await db.transaction().execute(async (trx) => {
    const outcome = await write(trx);
    if (outcome.announce) await addToOutbox(trx, outcome.announce);
    return outcome;
  });
  if (announce) await drainAfterWrite(db, publisher);
  return result;
}
