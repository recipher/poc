import type { Kysely, Selectable, Transaction } from "kysely";

import type { DB, Holidays } from "../../db/types.ts";

/** The kind of record a Holiday's History holds Changes to (ADR 0027). */
export const record = "holiday";

/** A Holiday as its Changes see it. */
export type ChangedHoliday = Pick<
  Selectable<Holidays>,
  | "id"
  | "version"
  | "name"
  | "date"
  | "observed"
  | "regions"
  | "removed"
  | "dropped"
  | "corrected"
>;

/**
 * The fields a Holiday's Changes hold, keyed as the Changes tab shows them:
 * never HolidayAPI's uuid or what the last Sync said, nor its Country and
 * year, which never change. Regions are by name, from `regionNames` (a code
 * it doesn't know stays a code). `id` and `version` say which record and
 * version the Change is to.
 */
export function changeFields(
  holiday: ChangedHoliday,
  regionNames: ReadonlyMap<string, string>,
) {
  return {
    id: holiday.id,
    version: holiday.version,
    name: holiday.name,
    date: holiday.date,
    observed: holiday.observed,
    regions: holiday.regions.map((code) => regionNames.get(code) ?? code),
    removed: holiday.removed,
    dropped: holiday.dropped,
    corrected: holiday.corrected,
  };
}

/** The English names of the Regions with `codes`, by code. */
export async function regionNames(
  db: Kysely<DB> | Transaction<DB>,
  codes: readonly string[],
): Promise<Map<string, string>> {
  if (codes.length === 0) return new Map();
  const rows = await db
    .selectFrom("regions")
    .select(["code", "name"])
    .where("code", "in", codes)
    .execute();
  return new Map(rows.map(({ code, name }) => [code, name]));
}
