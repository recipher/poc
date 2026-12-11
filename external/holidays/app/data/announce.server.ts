// What `npm run announce` does (ADR 0045, ADR 0055): announces every
// Country-year again, so a Copy of Holidays made after one last changed can
// be filled. The script, `db/announce-script.ts`, connects and finds the
// Bus.
import {
  holidaysDetailTypes,
  holidaysSource,
  type CountryYearSnapshotEvent,
} from "@poc/events";
import { PublishError, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { snapshotOf } from "./country-years.server.ts";

/** At most this many Events to a `publish`, as PutEvents takes. */
const batchSize = 10;

/**
 * Publishes one `Holidays announced` to `publisher` for each Country-year
 * in `country_years`, as a write would snapshot it and at its current
 * `version`, each with a new Event id. It reads them all at one moment, and
 * writes nothing: no version, no outbox row. Entities applies one only when
 * it's newer than what it holds, so it's safe to run again.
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
