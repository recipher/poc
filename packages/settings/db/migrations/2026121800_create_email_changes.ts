import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each Email change a User starts (ADR 0031), kept pending until its link
  // is followed, and then confirmed, or until it's cancelled or replaced by
  // another. Never deleted: `settings_app` can't.
  await db.schema
    .createTable("email_changes")
    // A ULID, which `Email changed` carries as its `id`.
    .addColumn("id", "text", (col) => col.primaryKey())
    // The User's Auth0 `user_id`.
    .addColumn("user_id", "text", (col) => col.notNull())
    .addColumn("old_email", "text", (col) => col.notNull())
    .addColumn("new_email", "text", (col) => col.notNull())
    // The SHA-256 of the link's token, never the token itself, so the
    // database alone can't confirm a change.
    .addColumn("token_hash", "text", (col) => col.notNull().unique())
    .addColumn("created_at", "timestamptz", (col) => col.notNull())
    .addColumn("expires_at", "timestamptz", (col) => col.notNull())
    .addColumn("state", "text", (col) =>
      col
        .notNull()
        .check(sql`state in ('pending', 'confirmed', 'cancelled', 'replaced')`),
    )
    .execute();
  // At most one pending change per User: starting another replaces it.
  await db.schema
    .createIndex("email_changes_one_pending")
    .on("email_changes")
    .column("user_id")
    .unique()
    .where(sql.ref("state"), "=", "pending")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("email_changes").execute();
}
