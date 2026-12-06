import { sql, type Insertable, type Kysely } from "kysely";

/**
 * Applies a record from an Event to the Copy `table`: inserts one the Copy
 * hasn't seen (so `changed` before `added` works), and overwrites one only
 * when `row.version` is higher than the Copy's, so duplicate and
 * out-of-order Events change nothing. It never deletes. `row` holds the
 * columns the Copy keeps, `id` and `version` among them.
 */
export async function applyToCopy<DB, Table extends keyof DB & string>(
  db: Kysely<DB>,
  table: Table,
  row: Insertable<DB[Table]> & { id: string; version: number },
): Promise<void> {
  await upsertNewer(db, table, [row]);
}

/**
 * Seeds the Copy `table` with the records an owner seeds, built from the
 * owner's own seed list so the two agree. Each goes in un-Archived at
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
 * only when the incoming `version` is higher.
 */
async function upsertNewer<DB>(
  db: Kysely<DB>,
  table: string,
  rows: readonly { id: string; version: number }[],
): Promise<void> {
  const [first] = rows;
  if (!first) return;
  // Kysely can't follow a table picked by a type parameter, so the query is
  // built untyped; the callers' types check the columns.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const copies = db as Kysely<any>;
  const columns = Object.keys(first).filter((column) => column !== "id");
  await copies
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
    .execute();
}
