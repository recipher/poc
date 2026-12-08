import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Every Page view the Shell put on the Bus as `Page viewed` (ADR 0037), at
  // its highest revision, for the Trails.
  await db.schema
    .createTable("page_views")
    // Made in the browser, the same on every revision of the Page view.
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("revision", "integer", (col) => col.notNull())
    // From the Shell's own Session: its `sid`, the User's `sub` (the
    // Impersonated User's, while impersonating) and the Impersonator's.
    .addColumn("sid", "text", (col) => col.notNull())
    .addColumn("user_sub", "text", (col) => col.notNull())
    .addColumn("impersonator_sub", "text")
    .addColumn("app", "text", (col) => col.notNull())
    .addColumn("location", "text", (col) => col.notNull())
    .addColumn("title", "text", (col) => col.notNull())
    .addColumn("via", "text", (col) => col.notNull())
    .addColumn("tab", "text", (col) => col.notNull())
    // The browser's clock, and the Shell server's.
    .addColumn("time", "timestamptz", (col) => col.notNull())
    .addColumn("received", "timestamptz", (col) => col.notNull())
    .execute();
  // A Trail reads one Session's Page views in time order.
  await db.schema
    .createIndex("page_views_sid_time")
    .on("page_views")
    .columns(["sid", "time"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("page_views").execute();
}
