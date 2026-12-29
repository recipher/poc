import type { Kysely, Selectable, Transaction } from "kysely";

import type { DB, Holidays } from "../../db/types.ts";

/** The kind of record a Holiday's History holds Changes to (ADR 0027). */
export const record = "holiday";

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
