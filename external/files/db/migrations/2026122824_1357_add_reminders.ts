import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // That each reminder went, so that it goes once (ADRs 0074 and 0116), on
  // what it's about.
  await db.schema
    .alterTable("file_requests")
    // The due date each was sent for: moving the date allows both again.
    .addColumn("due_soon_reminded_for", "date")
    .addColumn("overdue_reminded_for", "date")
    // When its due date last moved, if it has: one moved with less than 2
    // days to go has no reminder before it's due.
    .addColumn("due_on_moved_at", "timestamptz")
    .execute();
  await db.schema
    .alterTable("transfers")
    .addColumn("expiry_reminded_at", "timestamptz")
    // Of everyone who hadn't answered for their copies, at once.
    .addColumn("copies_reminded_at", "timestamptz")
    .execute();
  // Each report has its own, as one Transfer may be Reported again.
  await db.schema
    .alterTable("transfer_reports")
    .addColumn("reminded_at", "timestamptz")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("transfer_reports")
    .dropColumn("reminded_at")
    .execute();
  await db.schema
    .alterTable("transfers")
    .dropColumn("copies_reminded_at")
    .dropColumn("expiry_reminded_at")
    .execute();
  await db.schema
    .alterTable("file_requests")
    .dropColumn("due_on_moved_at")
    .dropColumn("overdue_reminded_for")
    .dropColumn("due_soon_reminded_for")
    .execute();
}
