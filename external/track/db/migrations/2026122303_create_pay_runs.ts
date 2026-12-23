import { sql, type Kysely } from "kysely";

/** A ULID's shape, Crockford's base 32. */
const ulid = sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Pay run: the tracked execution of one Regular cycle's Pay period
  // (`regular`), one Supplementary cycle's (`supplementary`) or one
  // Off-cycle (`off-cycle`), made from its Live Schedule. Its id is
  // Track's own, the same across Schedule versions; `schedule_id` and
  // `schedule_number` are the Schedule version it holds now. Its Pay
  // group, Supplementary cycle and Off-cycle are Entities' ids, with no
  // foreign key to a Copy, so a Schedule arriving before its parents still
  // lands. Its Pay period is null for an Off-cycle. `version` is its
  // History's. Rows are never deleted.
  await db.schema
    .createTable("pay_runs")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("cycle_kind", "text", (col) =>
      col
        .notNull()
        .check(sql`cycle_kind in ('regular', 'supplementary', 'off-cycle')`),
    )
    .addColumn("pay_group_id", "text", (col) => col.notNull())
    .addColumn("supplementary_cycle_id", "text")
    .addColumn("off_cycle_id", "text")
    .addColumn("period_first_day", "date")
    .addColumn("period_last_day", "date")
    .addColumn("pay_date", "date", (col) => col.notNull())
    .addColumn("schedule_id", "text", (col) => col.notNull().unique())
    .addColumn("schedule_number", "integer", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull().defaultTo(1))
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updated_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    // Each kind names exactly the cycle it's of, and has a Pay period
    // unless it's an Off-cycle.
    .addCheckConstraint(
      "pay_runs_cycle_check",
      sql`case cycle_kind
        when 'regular' then supplementary_cycle_id is null and off_cycle_id is null and period_first_day is not null
        when 'supplementary' then supplementary_cycle_id is not null and off_cycle_id is null and period_first_day is not null
        else supplementary_cycle_id is null and off_cycle_id is not null and period_first_day is null
      end`,
    )
    .execute();
  // One Pay run per schedule key, whatever its Schedule version.
  await sql`create unique index pay_runs_regular_key on pay_runs (pay_group_id, period_first_day) where cycle_kind = 'regular'`.execute(
    db,
  );
  await sql`create unique index pay_runs_supplementary_key on pay_runs (supplementary_cycle_id, period_first_day) where cycle_kind = 'supplementary'`.execute(
    db,
  );
  await sql`create unique index pay_runs_off_cycle_key on pay_runs (off_cycle_id) where cycle_kind = 'off-cycle'`.execute(
    db,
  );
  await sql`create index pay_runs_pay_date_idx on pay_runs (pay_date)`.execute(
    db,
  );

  // A Pay run's Milestones, in `position` order, as its Schedule plans
  // them: name, side of the Pay date, Milestone role (null for none) and
  // planned date, and its Milestone state. `reason` is held only while
  // Blocked or Skipped, `completed_at` and `completed_by` (an Author) only
  // while Completed. `removed` marks one a later Schedule version dropped,
  // kept, never deleted. `version` is its own History's.
  await db.schema
    .createTable("pay_run_milestones")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("pay_run_id", "text", (col) =>
      col.notNull().references("pay_runs.id"),
    )
    .addColumn("position", "integer", (col) => col.notNull())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("side", "text", (col) => col.notNull())
    .addColumn("role", "text")
    .addColumn("planned_date", "date", (col) => col.notNull())
    .addColumn("state", "text", (col) =>
      col
        .notNull()
        .defaultTo("pending")
        .check(
          sql`state in ('pending', 'in-progress', 'blocked', 'completed', 'skipped')`,
        ),
    )
    .addColumn("reason", "text")
    .addColumn("completed_at", "timestamptz")
    .addColumn("completed_by", "jsonb")
    .addColumn("removed", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("version", "integer", (col) => col.notNull().defaultTo(1))
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updated_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addCheckConstraint(
      "pay_run_milestones_reason_check",
      sql`(reason is not null and btrim(reason) <> '') = (state in ('blocked', 'skipped'))`,
    )
    .addCheckConstraint(
      "pay_run_milestones_completed_check",
      sql`(completed_at is not null and completed_by is not null) = (state = 'completed')
        and (completed_at is null) = (completed_by is null)`,
    )
    .execute();
  await sql`create index pay_run_milestones_pay_run_idx on pay_run_milestones (pay_run_id, position)`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("pay_run_milestones").execute();
  await db.schema.dropTable("pay_runs").execute();
}
