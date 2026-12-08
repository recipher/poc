import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // When each Session that sent `Session ended` ended (ADR 0037): at
  // sign-out, or when an Email change ended it. One row per `sid`, keeping
  // the earliest, so a duplicate changes nothing. A Session without one is
  // live or expired, by its Page views.
  await db.schema
    .createTable("session_ends")
    .addColumn("sid", "text", (col) => col.primaryKey())
    .addColumn("at", "timestamptz", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("session_ends").execute();
}
