// What `npm run announce` does (ADR 0045): announces every Account again, so
// a Copy of Accounts made after one last changed can be filled. The script,
// `db/announce-script.ts`, connects and finds the Bus.
import { newId, SYSTEM } from "@poc/db";
import {
  accountAnnouncedDetailType,
  type AccountAnnouncedEvent,
  accountSource,
} from "@poc/events";
import { publishInBatches, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { daysOf } from "./account-days.server.ts";
import { toAccountRecord, writtenColumns } from "./accounts.server.ts";

/**
 * Publishes one `Account announced` to `publisher` for each Account,
 * Archived ones included, whole and at its current `version`, with its
 * Closures and Worked Holidays, by System, each with a new Event id. It
 * writes nothing, and the Apps that keep a Copy apply it with
 * `applyToCopy`, so it's safe to run again.
 *
 * It publishes them in id order with `publishInBatches`, so throws a
 * `PublishError` naming every refused Event once it has tried them all,
 * and running it again announces them. It returns how many it announced.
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
  await publishInBatches(publisher, events);
  return events.length;
}
