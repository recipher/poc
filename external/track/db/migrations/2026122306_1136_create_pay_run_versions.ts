import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Pay run's Superseded snapshots: one per earlier Schedule version,
  // immutable, idempotent on its `schedule_id`. It holds the version's
  // number, Pay date and Pay period, and its Milestones in order, as JSON:
  // each one's position, name, side, role and planned date, and, unless
  // `planned_only`, its Milestone state, reason and completion as they
  // stood when a later version superseded it. `planned_only` marks a late
  // arrival's, an older version that came after the Pay run moved past it.
  // Expand only (ADR 0012): the old server never reads it.
  await db.schema
    .createTable("pay_run_versions")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    // The Pay run it's of. Pay runs are never deleted.
    .addColumn("pay_run_id", "text", (col) =>
      col.notNull().references("pay_runs.id"),
    )
    .addColumn("schedule_id", "text", (col) => col.notNull().unique())
    .addColumn("schedule_number", "integer", (col) => col.notNull())
    .addColumn("pay_date", "date", (col) => col.notNull())
    .addColumn("period_first_day", "date")
    .addColumn("period_last_day", "date")
    .addColumn("planned_only", "boolean", (col) => col.notNull())
    .addColumn("milestones", "jsonb", (col) =>
      col.notNull().check(sql`jsonb_typeof(milestones) = 'array'`),
    )
    // When Track recorded it: the write's transaction's time.
    .addColumn("recorded_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    // One snapshot per Schedule version of a Pay run, read by its number.
    .addUniqueConstraint("pay_run_versions_number_key", [
      "pay_run_id",
      "schedule_number",
    ])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("pay_run_versions").execute();
}
