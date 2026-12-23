import { sql, type Kysely } from "kysely";

/** Holds the `id`, `name` and `email` strings an Author has. */
const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Notes Administrators keep on a Pay run: plain text, never changed
  // or removed, and no Change, so no `version`. Expand only (ADR 0012):
  // the old server never reads it.
  await db.schema
    .createTable("pay_run_notes")
    // The Note's own id, a ULID.
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    // The Pay run it's on. Pay runs are never deleted.
    .addColumn("pay_run_id", "text", (col) =>
      col.notNull().references("pay_runs.id"),
    )
    // Trimmed, and 1 to 2,000 characters, as the App checks it.
    .addColumn("text", "text", (col) =>
      col.notNull().check(sql`char_length(text) between 1 and 2000`),
    )
    // Who wrote it, as they were then: never moved by an Email change.
    .addColumn("author", "jsonb", (col) =>
      col.notNull().check(isAuthor("author")),
    )
    // When it was written: the write's transaction's time.
    .addColumn("at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  // A Pay run's Notes read newest first from the index.
  await db.schema
    .createIndex("pay_run_notes_pay_run_id_at_idx")
    .on("pay_run_notes")
    .columns(["pay_run_id", "at desc", "id desc"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("pay_run_notes").execute();
}
