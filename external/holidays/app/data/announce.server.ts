// What `npm run announce` does (ADR 0045, ADR 0055, ADR 0122): announces
// every Country-year and every Working week again, so a Copy of them made
// after one last changed can be filled. The script, `db/announce-script.ts`,
// connects and finds the Bus.
import { newId, SYSTEM } from "@poc/db";
import {
  holidaysDetailTypes,
  holidaysSource,
  workingWeekAnnouncedDetailType,
  type CountryYearSnapshotEvent,
  type WorkingWeekAnnouncedEvent,
} from "@poc/events";
import { publishInBatches, type Publisher } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { snapshotOf } from "./country-years.server.ts";
import {
  workingWeekChangeColumns,
  workingWeekRecordOf,
} from "./working-weeks.server.ts";

/** An Event `npm run announce` publishes. */
export type AnnouncedEvent =
  CountryYearSnapshotEvent | WorkingWeekAnnouncedEvent;

/** How many of each `npm run announce` announced. */
export interface Announced {
  countryYears: number;
  workingWeeks: number;
}

/**
 * Publishes to `publisher` one `Holidays announced` for each Country-year,
 * then one `Working week announced` for each Working week, removed ones
 * included, each at its current `version` with a new Event id. It reads
 * them all at one moment, and writes no outbox row and bumps no version. A
 * Copy applies one only when it's newer than what it holds, so it's safe to
 * run again. Nothing else announces the Working weeks a migration seeded.
 *
 * It publishes with `publishInBatches`, so throws a `PublishError` naming
 * every refused Event once it has tried them all, and running it again
 * announces them.
 */
export async function announceHolidays(
  db: Kysely<DB>,
  publisher: Publisher<AnnouncedEvent>,
): Promise<Announced> {
  const { countryYears, workingWeeks } = await db
    .transaction()
    .setIsolationLevel("repeatable read")
    .execute(async (trx) => ({
      countryYears: await countryYearEvents(trx),
      workingWeeks: await workingWeekEvents(trx),
    }));

  await publishInBatches<AnnouncedEvent>(publisher, [
    ...countryYears,
    ...workingWeeks,
  ]);
  return {
    countryYears: countryYears.length,
    workingWeeks: workingWeeks.length,
  };
}

/**
 * Each Country-year in `country_years`, by Country then year, as a write
 * would snapshot it.
 *
 * First it gives version 1 to any Country-year with Holidays and no row,
 * as the backfill did: one the deploy before `country_years` wrote to
 * after the backfill ran, before its new server took over. So it's
 * announced, and its next write, version 2, replaces what this announces.
 */
async function countryYearEvents(
  trx: Transaction<DB>,
): Promise<CountryYearSnapshotEvent[]> {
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
}

/** Each Working week, by Country, as its Events carry it, by System. */
async function workingWeekEvents(
  trx: Transaction<DB>,
): Promise<WorkingWeekAnnouncedEvent[]> {
  const rows = await trx
    .selectFrom("workingWeeks")
    .select(workingWeekChangeColumns)
    .orderBy("country")
    .execute();
  return rows.map((row) => ({
    source: holidaysSource,
    detailType: workingWeekAnnouncedDetailType,
    detail: {
      id: newId(),
      by: SYSTEM,
      workingWeek: workingWeekRecordOf(row),
    },
  }));
}
