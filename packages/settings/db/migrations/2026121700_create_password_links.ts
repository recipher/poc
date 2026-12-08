import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // When each User last asked for a password link, so they can ask at most
  // once a minute, whichever server they ask.
  await db.schema
    .createTable("password_links")
    // The User's Auth0 `user_id`.
    .addColumn("user_id", "text", (col) => col.primaryKey())
    .addColumn("requested_at", "timestamptz", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("password_links").execute();
}
