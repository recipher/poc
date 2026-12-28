import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What the hourly job looks for (ADR 0113), so that it reads what's due and
  // not six years of records. A Transfer's six years go by
  // `transfers_sent_at_idx`.
  await db.schema
    .createIndex("transfers_expiring_idx")
    .on("transfers")
    .column("expires_on")
    .where(sql.ref("status"), "=", sql.lit("available"))
    .execute();
  await db.schema
    .createIndex("transfers_files_left_idx")
    .on("transfers")
    .column("status")
    .where(sql.ref("files_deleted_at"), "is", null)
    .execute();
  await db.schema
    .createIndex("downloads_traced_idx")
    .on("downloads")
    .column("at")
    .where(sql<boolean>`network_address is not null or browser is not null`)
    .execute();
  await db.schema
    .createIndex("file_requests_closed_at_idx")
    .on("file_requests")
    .column("closed_at")
    .where(sql.ref("closed_at"), "is not", null)
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex("file_requests_closed_at_idx").execute();
  await db.schema.dropIndex("downloads_traced_idx").execute();
  await db.schema.dropIndex("transfers_files_left_idx").execute();
  await db.schema.dropIndex("transfers_expiring_idx").execute();
}
