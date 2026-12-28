import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each time someone was handed one file (ADR 0114), kept apart from
  // History since it changes no record. `@poc/db`'s role step lets
  // `files_app` insert and select, never update or delete.
  await db.schema
    .createTable("downloads")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("file_id", "text", (col) =>
      col.notNull().references("transfer_files.id"),
    )
    .addColumn("at", "timestamptz", (col) => col.notNull())
    // The side they acted as, which may be only one of those they're on.
    .addColumn("side", "text", (col) =>
      col.notNull().check(sql`side in ('operations_team', 'counterparty')`),
    )
    // Who, by their Auth0 id, with their name and email as they were.
    .addColumn("user_id", "text", (col) => col.notNull())
    .addColumn("user_name", "text", (col) => col.notNull())
    .addColumn("user_email", "text", (col) => col.notNull())
    // Null when it wasn't known, and once a year has passed.
    .addColumn("network_address", "text")
    .addColumn("browser", "text")
    .execute();
  await db.schema
    .createIndex("downloads_file_id_idx")
    .on("downloads")
    .columns(["file_id", "at"])
    .execute();
  // One person's, by date.
  await db.schema
    .createIndex("downloads_user_id_idx")
    .on("downloads")
    .columns(["user_id", "at"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("downloads").execute();
}
