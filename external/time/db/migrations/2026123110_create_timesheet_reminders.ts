import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Timesheet reminders sent (ADR 0079): one row per Worker and date
  // reminded as Missing, written in the transaction that puts its
  // `Timesheet missing` in the outbox, so no day is reminded twice. Never
  // deleted, so a day recorded and later emptied isn't reminded again.
  // `worker_id` is a Worker's id in Worker, with no foreign key to Time's
  // Copy. Expand only (ADR 0012): a new table the old server never reads.
  await db.schema
    .createTable("timesheet_reminders")
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("date", "date", (col) => col.notNull())
    .addColumn("reminded_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addPrimaryKeyConstraint("timesheet_reminders_pkey", ["worker_id", "date"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("timesheet_reminders").execute();
}
