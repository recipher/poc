import { sql, type Insertable, type Kysely } from "kysely";

import type { CountryYearSnapshotDetail } from "../index.ts";

/** A Country-year as a Copy holds it: a snapshot without its Event's id. */
export type HeldCountryYear = Omit<CountryYearSnapshotDetail, "id">;

/**
 * Applies a record from an Event to the Copy `table`: inserts one the Copy
 * hasn't seen (so `changed` before `added` works), and overwrites one only
 * when `row.version` is higher than the Copy's, so duplicate and
 * out-of-order Events change nothing. It never deletes. `row` holds the
 * columns the Copy keeps, `id` and `version` among them. It resolves to
 * whether it changed the Copy: true when it inserted or overwrote the row,
 * false when the Copy already had this `version` or a higher one.
 */
export async function applyToCopy<DB, Table extends keyof DB & string>(
  db: Kysely<DB>,
  table: Table,
  row: Insertable<DB[Table]> & { id: string; version: number },
): Promise<boolean> {
  return (await upsertNewer(db, table, [row])) === 1;
}

/**
 * Applies a Country-year snapshot (ADR 0055) to the Copy `table`, a table
 * keyed by `country` and `year` with `version` and `holidays` (jsonb)
 * columns: inserts one the Copy hasn't seen, and replaces one whole only when
 * `countryYear.version` is higher than the Copy's, so a duplicate or a late
 * older snapshot changes nothing. An empty list of Holidays is held like any
 * other. It never deletes, so a Country-year is never pruned. It resolves to
 * whether it changed the Copy.
 */
export async function applyCountryYear<DB, Table extends keyof DB & string>(
  db: Kysely<DB>,
  table: Table,
  { country, year, version, holidays }: HeldCountryYear,
): Promise<boolean> {
  // Kysely can't follow a table picked by a type parameter, as in
  // `upsertNewer`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const copies = db as Kysely<any>;
  const name: string = table;
  const result = await copies
    .insertInto(name)
    .values({ country, year, version, holidays: JSON.stringify(holidays) })
    .onConflict((oc) =>
      oc
        .columns(["country", "year"])
        .doUpdateSet((eb) => ({
          version: eb.ref("excluded.version"),
          holidays: eb.ref("excluded.holidays"),
        }))
        .where(sql<boolean>`${sql.ref(`${name}.version`)} < excluded.version`),
    )
    .executeTakeFirst();
  return Number(result.numInsertedOrUpdatedRows ?? 0n) === 1;
}

/**
 * Seeds the Copy `table` with the records an owning App seeds, built from the
 * owning App's own seed list so the two agree. Each goes in un-Archived at
 * `version 1` and, as with `applyToCopy`, overwrites a row only when that
 * `version` is higher, so it adds the records the Copy lacks and never rolls
 * back one Events have moved on. `rows` hold the columns the Copy keeps,
 * bar `archived` and `version`.
 */
export async function seedCopy<DB, Table extends keyof DB & string>(
  db: Kysely<DB>,
  table: Table,
  rows: readonly (Omit<Insertable<DB[Table]>, "archived" | "version"> & {
    id: string;
  })[],
): Promise<void> {
  await upsertNewer(
    db,
    table,
    rows.map((row) => ({ ...row, archived: false, version: 1 })),
  );
}

/**
 * Upserts `rows`, which share their columns, into `table`, overwriting a row
 * only when the incoming `version` is higher. It resolves to how many rows
 * it inserted or overwrote.
 */
async function upsertNewer<DB>(
  db: Kysely<DB>,
  table: string,
  rows: readonly { id: string; version: number }[],
): Promise<number> {
  const [first] = rows;
  if (!first) return 0;
  // Kysely can't follow a table picked by a type parameter, so the query is
  // built untyped; the callers' types check the columns.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const copies = db as Kysely<any>;
  const columns = Object.keys(first).filter((column) => column !== "id");
  const result = await copies
    .insertInto(table)
    .values([...rows])
    .onConflict((oc) =>
      oc
        .column("id")
        .doUpdateSet((eb) =>
          Object.fromEntries(
            columns.map((column) => [column, eb.ref(`excluded.${column}`)]),
          ),
        )
        .where(sql<boolean>`${sql.ref(`${table}.version`)} < excluded.version`),
    )
    .executeTakeFirst();
  return Number(result.numInsertedOrUpdatedRows ?? 0n);
}
