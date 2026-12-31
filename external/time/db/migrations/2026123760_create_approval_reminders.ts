import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The reminders sent of requests that still need a decision (ADR 0126):
  // one row per request and day, written in the transaction that puts its
  // `Time off awaiting approval` in the outbox, so none is sent twice in a
  // day. `at_step_since` is when the request had reached the step it was
  // reminded of, or when it was made for one from before that was kept:
  // the count starts again once the request reaches a step later than that.
  // Never deleted. Expand only (ADR 0012): a new table the old server never
  // reads.
  await db.schema
    .createTable("approval_reminders")
    .addColumn("time_off_id", "text", (col) =>
      col.notNull().references("time_off.id"),
    )
    .addColumn("reminded_on", "date", (col) => col.notNull())
    .addColumn("at_step_since", "timestamptz", (col) => col.notNull())
    .addColumn("reminder", "text", (col) =>
      col.notNull().check(sql`reminder in ('usual', 'before_start')`),
    )
    .addColumn("reminded_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addPrimaryKeyConstraint("approval_reminders_pkey", [
      "time_off_id",
      "reminded_on",
    ])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("approval_reminders").execute();
}
