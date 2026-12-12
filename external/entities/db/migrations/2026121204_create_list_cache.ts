import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each User's ListObjects answer for the Legal Entities list: the
  // Accounts whose Legal Entities they may view (ADRs 0035, 0062), one row
  // per User, relation and type (`@poc/fga/server`'s `listCache`). Expand
  // only (ADR 0012): the old server never reads it. `entities_app` needs no
  // `DELETE` on it: clearing an answer sets its `fetched_at` to the epoch.
  await db.schema
    .createTable("list_cache")
    // Lowercased, as FGA knows the User.
    .addColumn("email", "text", (col) => col.notNull())
    .addColumn("relation", "text", (col) => col.notNull())
    .addColumn("type", "text", (col) => col.notNull())
    .addColumn("ids", sql`text[]`, (col) => col.notNull())
    .addColumn("fetched_at", "timestamptz", (col) => col.notNull())
    .addPrimaryKeyConstraint("list_cache_pkey", ["email", "relation", "type"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("list_cache").execute();
}
