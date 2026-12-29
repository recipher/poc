import { sql, type Insertable, type Kysely } from "kysely";

import type { CountryYearSnapshotDetail } from "../index.ts";

export type HeldCountryYear = Omit<CountryYearSnapshotDetail, "id">;

/**
 * Inserts unseen rows (so `changed` before `added` works) and overwrites only
 * when `row.version` is higher, so duplicate and out-of-order Events are
 * no-ops. Never deletes. Resolves to whether the Copy changed.
 */
export async function applyToCopy<DB, Table extends keyof DB & string>(
  db: Kysely<DB>,
  table: Table,
  row: Insertable<DB[Table]> & { id: string; version: number },
): Promise<boolean> {
  return (await upsertNewer(db, table, [row])) === 1;
}

/**
 * Applies a Country-year snapshot (ADR 0055), overwriting only when
 * `version` is higher. Never deletes. Resolves to whether the Copy changed.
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
