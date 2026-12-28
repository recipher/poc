// Announcing Country-years (ADR 0055): each write to a Country-year's
// Holidays, a Sync's Country merge or an Administrator's, locks and bumps
// its `country_years` row and adds a snapshot of it to the outbox, in the
// write's own transaction (ADR 0044).
import { newId } from "@poc/db";
import {
  holidaysDetailTypes,
  holidaysSource,
  type CountryYearSnapshotDetail,
  type CountryYearSnapshotEvent,
  type HolidaysEvent,
  type SnapshotHoliday,
  type WorkingWeekEvent,
} from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import type { Country } from "@poc/ui/lib/countries";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { snapshotRegions } from "../lib/snapshot-regions.ts";

/**
 * The Events Holidays' outbox holds: `Sync finished`, the snapshots, and
 * the Working weeks' (`working-weeks.server.ts`).
 */
export type HolidaysOutboxEvent =
  HolidaysEvent | CountryYearSnapshotEvent | WorkingWeekEvent;

/**
 * Bumps `country`'s `year` to its next version, locking its row (and adding
 * it at version 1 the first time) for the rest of `trx`, then adds its
 * `Holidays changed` snapshot, as `trx` sees it, to the outbox. Call it once
 * the write's Holidays are written, so the snapshot holds them.
 *
 * With `unlessHeld`, for a Sync's merge that changed nothing, it does both
 * only for a Country-year with no row yet: its first.
 */
export async function announceCountryYear(
  trx: Transaction<DB>,
  country: Country,
  year: number,
  { unlessHeld = false }: { unlessHeld?: boolean } = {},
): Promise<void> {
  const bumped = await trx
    .insertInto("countryYears")
    .values({ country, year, version: 1 })
    .onConflict((oc) => {
      const conflict = oc.columns(["country", "year"]);
      return unlessHeld
        ? conflict.doNothing()
        : conflict.doUpdateSet((eb) => ({
            version: eb("countryYears.version", "+", 1),
          }));
    })
    .returning("version")
    .executeTakeFirst();
  if (!bumped) return;

  await addToOutbox(trx, {
    source: holidaysSource,
    detailType: holidaysDetailTypes.holidaysChanged,
    detail: await snapshotOf(trx, country, year, bumped.version),
  });
}

/**
 * `country`'s `year` as a snapshot carries it, at `version`, with a new
 * Event id: only the Holidays that count, neither Removed nor Dropped, by
 * date then name, each with its Regions as `@poc/ui` codes them. A Holiday
 * none of whose Regions map is left out (`snapshotRegions`).
 */
export async function snapshotOf(
  db: Kysely<DB> | Transaction<DB>,
  country: Country,
  year: number,
  version: number,
): Promise<CountryYearSnapshotDetail> {
  const rows = await db
    .selectFrom("holidays")
    .select(["name", "date", "observed", "regions"])
    .where("country", "=", country)
    .where("year", "=", year)
    .where("removed", "=", false)
    .where("dropped", "=", false)
    .orderBy("date")
    .orderBy("name")
    .orderBy("id")
    .execute();
  const holidays = rows.flatMap(
    ({ name, date, observed, regions }): SnapshotHoliday[] => {
      const mapped = snapshotRegions(country, regions);
      if (!mapped) return [];
      return [{ name, date, ...(observed && { observed }), regions: mapped }];
    },
  );
  return { id: newId(), country, year, version, holidays };
}
