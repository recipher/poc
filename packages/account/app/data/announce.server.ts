// What `npm run announce` does (ADR 0045): announces every Account again, so
// a Copy of Accounts made after one last changed can be filled. The script,
// `db/announce-script.ts`, connects and finds the Bus.
import { newId, SYSTEM } from "@poc/db";
import {
  accountAnnouncedDetailType,
  type AccountAnnouncedEvent,
  accountSource,
} from "@poc/events";
import { PublishError, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { daysOf } from "./account-days.server.ts";
import { toAccountRecord, writtenColumns } from "./accounts.server.ts";

/** At most this many Events to a `publish`, as PutEvents takes. */
const batchSize = 10;

/**
 * Publishes one `Account announced` to `publisher` for each Account,
 * Archived ones included, whole and at its current `version`, with its
 * Closures and Worked Holidays, by System, each with a new Event id. It writes nothing, and the Apps that keep a Copy
 * apply it with `applyToCopy`, so it's safe to run again.
 *
 * It publishes 10 at a time, in id order. A batch that's refused, in part
 * or whole, doesn't stop the rest: once every batch has been tried, it
 * throws a `PublishError` naming every refused Event, and running it again
 * announces them. Any other error stops it at once. It returns how many it
 * announced.
 */
export async function announceAccounts(
  db: Kysely<DB>,
  publisher: Publisher<AccountAnnouncedEvent>,
): Promise<number> {
  const accounts = await db
    .selectFrom("accounts")
    .select(writtenColumns)
    .orderBy("id")
    .execute();
  const events: AccountAnnouncedEvent[] = [];
  for (const account of accounts) {
    events.push({
      source: accountSource,
      detailType: accountAnnouncedDetailType,
      detail: {
        id: newId(),
        by: SYSTEM,
        account: toAccountRecord(account, await daysOf(db, account.id)),
      },
    });
  }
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
