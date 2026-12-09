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
  // Each Account's Notes: plain text a User writes about it, kept with its
  // Author, as they were then, and when. Expand only (ADR 0012): the old
  // server never reads it.
  await db.schema
    .createTable("notes")
    // The Note's own id, a ULID.
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    // The Account's id. Accounts are never deleted, so, as the History's
    // `record_id`, it needs no foreign key.
    .addColumn("account_id", "text", (col) => col.notNull())
    // Trimmed by the App before it's kept.
    .addColumn("text", "text", (col) =>
      col.notNull().check(sql`char_length(text) between 1 and 2000`),
    )
    // Who wrote it, as they were then: never moved, not by an Email change.
    .addColumn("author", "jsonb", (col) =>
      col.notNull().check(isAuthor("author")),
    )
    // The adding transaction's time.
    .addColumn("at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  // An Account's Notes read newest first from the index.
  await db.schema
    .createIndex("notes_account_at_idx")
    .on("notes")
    .columns(["account_id", "at desc", "id desc"])
    .execute();

  // A Note can never be changed or removed, by anyone: the App's role is
  // granted update on every table, so the table refuses it itself.
  await sql`
    create function refuse_note_change() returns trigger
    language plpgsql as $$
    begin
      raise exception 'A Note can never be changed or removed';
    end
    $$`.execute(db);
  await sql`
    create trigger notes_add_only
    before update or delete on notes
    for each row execute function refuse_note_change()`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("notes").execute();
  await sql`drop function refuse_note_change()`.execute(db);
}
