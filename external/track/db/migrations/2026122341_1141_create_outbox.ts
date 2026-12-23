import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Events each write adds in its own transaction, until they're published
  // (`@poc/events`, ADR 0044), as Time's outbox: for Track's pages to be
  // nudged (ADR 0068). Expand only (ADR 0012): a new table the old server
  // never reads.
  await db.schema
    .createTable("outbox")
    // The Event's own id, a ULID, so ids sort oldest first.
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("source", "text", (col) => col.notNull())
    .addColumn("detail_type", "text", (col) => col.notNull())
    .addColumn("detail", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();
  // `migrate` lets `track_app` delete from it once it exists, as a drain
  // deletes the Events it published.
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("outbox").execute();
}
