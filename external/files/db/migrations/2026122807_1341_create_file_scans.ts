import { type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What the scanner has said of each file in the bucket, by its key there:
  // a scan starts as a file arrives, so it may end before the file's Transfer
  // is made. No foreign key, for the same reason.
  await db.schema
    .createTable("file_scans")
    .addColumn("storage_key", "text", (col) => col.primaryKey())
    // The scanner's worst answer so far, or null while it has given none.
    .addColumn("result", "text")
    // The malware's name, as the scanner gave it, in an infected file.
    .addColumn("malware", "text")
    // When its one more scan was asked for.
    .addColumn("asked_again_at", "timestamptz")
    .execute();

  // Expand only (ADR 0012). Why a file had its Transfer Refused, on each file
  // that did: the App's own list of reasons, which grows without a migration.
  await db.schema
    .alterTable("transfer_files")
    .addColumn("refusal", "text")
    .addColumn("malware", "text")
    .execute();
  // When its files were deleted from the bucket, which follows the move that
  // ends it, so one that fails is known and tried again.
  await db.schema
    .alterTable("transfers")
    .addColumn("files_deleted_at", "timestamptz")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("transfers")
    .dropColumn("files_deleted_at")
    .execute();
  await db.schema
    .alterTable("transfer_files")
    .dropColumn("refusal")
    .dropColumn("malware")
    .execute();
  await db.schema.dropTable("file_scans").execute();
}
