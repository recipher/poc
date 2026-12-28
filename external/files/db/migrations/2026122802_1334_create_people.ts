import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each person who has used Files (ADR 0117), with their name and their
  // email, lowercased, now. `email_changed_at` is when the last `Email
  // changed` applied was confirmed, so an older one arriving late changes
  // nothing, and `previous_email` the one it moved them from.
  await db.schema
    .createTable("people")
    // Their Auth0 `user_id`.
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("email", "text", (col) => col.notNull())
    .addColumn("previous_email", "text")
    .addColumn("email_changed_at", "timestamptz")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("people").execute();
}
