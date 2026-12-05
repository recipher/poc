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
  // Kysely can't follow a table picked by a type parameter, so the query is
  // built untyped; `row`'s type checks the columns.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const copies = db as Kysely<any>;
  const name: string = table;
  const columns = Object.keys(row).filter((column) => column !== "id");
  await copies
    .insertInto(name)
    .values(row)
    .onConflict((oc) =>
      oc
        .column("id")
        .doUpdateSet((eb) =>
          Object.fromEntries(
            columns.map((column) => [column, eb.ref(`excluded.${column}`)]),
          ),
        )
        .where(sql<boolean>`${sql.ref(`${name}.version`)} < excluded.version`),
    )
    .execute();
}
