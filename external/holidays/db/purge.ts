import { sql, type Kysely } from "kysely";

import { record } from "../app/data/changes.server.ts";
import { announceCountryYear } from "../app/data/country-years.server.ts";
import { stuckAfter } from "../app/sync/sync.server.ts";
import type { SyncReason } from "../app/sync/types.ts";
import type { DB } from "./types.ts";

/** Why HolidayAPI stopped a run, which the licence error shows. */
const stoppedReasons: SyncReason[] = ["licence", "key-refused"];

/**
 * How many rows the purge deleted, from each table, and how many
 * Country-years it announced again.
 */
export interface Purged {
  holidays: number;
  changes: number;
  regions: number;
  syncs: number;
  announced: number;
}

/**
 * Deletes what came from HolidayAPI, for when its licence lapses (ADR
 * 0030), in one transaction: every Holiday with a HolidayAPI uuid, whatever
 * its markers, with all of its History (the one exception to History being
 * insert-only); the Regions no Added Holiday uses; and every Sync run but
 * the latest HolidayAPI stopped, which keeps the licence error showing.
 * Added Holidays and their History stay.
 *
 * Then, in the same transaction, it announces every Country-year Holidays
 * holds again (ADR 0056), bumped to its next version, so Entities' and
 * Account's Copies drop what was deleted: its outbox gets a snapshot of each, holding only
 * its Added Holidays, or none. A drain, or the sweep, publishes them.
 *
 * `db` connects as the database's owner: it throws, deleting nothing, as
 * `holidays_app`, which may never delete History, or while a Sync runs,
 * which would put HolidayAPI's Holidays back. A run stuck past 15 minutes
 * doesn't count as running.
 */
export async function purge(db: Kysely<DB>): Promise<Purged> {
  return db.transaction().execute(async (trx) => {
    const {
      rows: [{ user, owner }],
    } = await sql<{ user: string; owner: boolean }>`
      select current_user as user, pg_has_role(current_user, datdba, 'usage') as owner
      from pg_database where datname = current_database()`.execute(trx);
    if (!owner) {
      throw new Error(`Run the purge as the database's owner, not ${user}.`);
    }

    // No Sync starts, or saves a Country, until the purge commits.
    await sql`lock table syncs in share row exclusive mode`.execute(trx);
    const running = await trx
      .selectFrom("syncs")
      .select("id")
      .where("outcome", "is", null)
      .where("startedAt", ">=", sql<Date>`now() - ${stuckAfter}::interval`)
      .executeTakeFirst();
    if (running) {
      throw new Error("A Sync is running: wait for it to stop, then purge.");
    }

    const synced = trx
      .selectFrom("holidays")
      .select("id")
      .where("uuid", "is not", null);
    const changes = await trx
      .deleteFrom("history")
      .where("recordKind", "=", record)
      .where("recordId", "in", synced)
      .executeTakeFirst();
    const holidays = await trx
      .deleteFrom("holidays")
      .where("uuid", "is not", null)
      .executeTakeFirst();

    // Every Holiday left is Added.
    const regions = await trx
      .deleteFrom("regions")
      .where(
        "code",
        "not in",
        trx
          .selectFrom("holidays")
          .select(sql<string>`unnest(regions)`.as("code")),
      )
      .executeTakeFirst();

    const stopped = await trx
      .selectFrom("syncs")
      .select("id")
      .where("outcome", "=", "failed")
      .where("reason", "in", stoppedReasons)
      .orderBy("finishedAt", "desc")
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirst();
    const syncs = await trx
      .deleteFrom("syncs")
      .$if(stopped !== undefined, (query) =>
        query.where("id", "!=", stopped!.id),
      )
      .executeTakeFirst();

    // Entities' and Account's Copies hold what was deleted too (ADRs 0056,
    // 0063): each Country-year goes out again, bumped, as what's left of it.
    const held = await trx
      .selectFrom("countryYears")
      .select(["country", "year"])
      .orderBy("country")
      .orderBy("year")
      .execute();
    for (const { country, year } of held) {
      await announceCountryYear(trx, country, year);
    }

    return {
      holidays: Number(holidays.numDeletedRows),
      changes: Number(changes.numDeletedRows),
      regions: Number(regions.numDeletedRows),
      syncs: Number(syncs.numDeletedRows),
      announced: held.length,
    };
  });
}
