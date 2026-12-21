import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Requirement reminders sent (ADR 0074, ADR 0079): one row per
  // Worker, Type, Requirement and Leave year reminded as not yet booked,
  // written in the transaction that puts its `Requirement not yet booked`
  // in the outbox, so none is reminded twice. Never deleted, so one booked
  // and later cancelled isn't reminded again. `worker_id` is a Worker's id
  // in Worker, `requirement_id` a Requirement's id among its Type's
  // Scheduling rules, with no foreign key to either: a Policy's rules are
  // rewritten whole on each save. Expand only (ADR 0012): a new table the
  // old server never reads.
  await db.schema
    .createTable("requirement_reminders")
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull())
    .addColumn("requirement_id", "text", (col) => col.notNull())
    .addColumn("leave_year_first_day", "date", (col) => col.notNull())
    .addColumn("reminded_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addPrimaryKeyConstraint("requirement_reminders_pkey", [
      "worker_id",
      "type_id",
      "requirement_id",
      "leave_year_first_day",
    ])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("requirement_reminders").execute();
}
