// What `npm run announce` does (ADR 0045, ADR 0055): announces every
// Country-year again, so a Copy of Holidays made after one last changed can
// be filled. The script, `db/announce-script.ts`, connects and finds the
// Bus.
import {
  holidaysDetailTypes,
  holidaysSource,
  type CountryYearSnapshotEvent,
} from "@poc/events";
import { publishInBatches, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { snapshotOf } from "./country-years.server.ts";

/**
 * Publishes one `Holidays announced` to `publisher` for each Country-year
 * in `country_years`, as a write would snapshot it and at its current
 * `version`, each with a new Event id. It reads them all at one moment, and
 * writes no outbox row and bumps no version. Entities applies one only when
 * it's newer than what it holds, so it's safe to run again.
 *
 * First it gives version 1 to any Country-year with Holidays and no row,
 * as the backfill did: one the deploy before `country_years` wrote to
 * after the backfill ran, before its new server took over. So it's
 * announced, and its next write, version 2, replaces what this announces.
 *
 * It publishes 10 at a time, by Country then year. A batch that's refused,
 * in part or whole, doesn't stop the rest: once every batch has been tried,
 * it throws a `PublishError` naming every refused Event, and running it
 * again announces them. Any other error stops it at once. It returns how
 * many it announced.
 */
export async function announceCountryYears(
  db: Kysely<DB>,
  publisher: Publisher<CountryYearSnapshotEvent>,
): Promise<number> {
  const events = await db
    .transaction()
    .setIsolationLevel("repeatable read")
    .execute(async (trx) => {
      await trx
        .insertInto("countryYears")
        .columns(["country", "year", "version"])
        .expression((eb) =>
          eb
            .selectFrom("holidays")
            .select(["country", "year", eb.lit(1).as("version")])
            .distinct(),
        )
        .onConflict((oc) => oc.columns(["country", "year"]).doNothing())
        .execute();
      const countryYears = await trx
        .selectFrom("countryYears")
        .selectAll()
        .orderBy("country")
        .orderBy("year")
        .execute();
      const events: CountryYearSnapshotEvent[] = [];
      for (const { country, year, version } of countryYears) {
        events.push({
          source: holidaysSource,
          detailType: holidaysDetailTypes.holidaysAnnounced,
          detail: await snapshotOf(trx, country, year, version),
        });
      }
      return events;
    });

  await publishInBatches(publisher, events);
  return events.length;
}
