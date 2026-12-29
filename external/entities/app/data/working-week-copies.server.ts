// Entities' Copy of Holidays' Working weeks, one row a Country (ADR 0122):
// what `receive` applies their Events to, and Schedules read. It began as
// Entities' own Working weeks, at version 0.
import type { WorkingWeekRecord } from "@poc/events";
import type { Country } from "@poc/ui/lib/countries";
import type { IsoWeekday, WorkingWeek } from "@poc/ui/lib/working-weeks";
import { sql, type Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies a Country's Working week to the Copy with one upsert, replacing
 * the one held only when the incoming `version` is higher, so a duplicate
 * or a late older Event changes nothing. By Country, not by id, as one held
 * at version 0 was Entities' own. It never deletes: a removed one stays,
 * marked so.
 */
export async function applyWorkingWeek(
  db: Kysely<DB>,
  { country, days, removed, version }: WorkingWeekRecord,
): Promise<void> {
  await db
    .insertInto("workingWeekCopies")
    .values({
      country: country as Country,
      days: days as IsoWeekday[],
      removed,
      version,
    })
    .onConflict((oc) =>
      oc
        .column("country")
        .doUpdateSet((eb) => ({
          days: eb.ref("excluded.days"),
          removed: eb.ref("excluded.removed"),
          version: eb.ref("excluded.version"),
        }))
        .where(sql<boolean>`working_week_copies.version < excluded.version`),
    )
    .execute();
}

/**
 * The Working weeks held of `countries`, without those removed: a Country
 * with none counts Monday to Friday.
 */
export function workingWeeksHeld(
  db: Kysely<DB>,
  countries: readonly Country[],
): Promise<WorkingWeek[]> {
  return db
    .selectFrom("workingWeekCopies")
    .select(["country", "days"])
    .where("removed", "=", false)
    .where("country", "in", countries)
    .execute();
}
