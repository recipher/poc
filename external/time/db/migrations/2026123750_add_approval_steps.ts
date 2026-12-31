import { type Kysely, sql } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // An Account's own Approval workflow (ADR 0126): one row per Account that
  // has ever had one. `steps` null is one back on the default, its row kept,
  // so its version goes on rising and a save from an old page is refused.
  // `account_id` is an Account's id in Account, with no foreign key.
  await db.schema
    .createTable("approval_workflows")
    .addColumn("account_id", "text", (col) => col.primaryKey())
    .addColumn("steps", "jsonb", (col) =>
      col.check(
        sql`jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 5`,
      ),
    )
    .addColumn("version", "integer", (col) => col.notNull().defaultTo(1))
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("created_by", "jsonb", (col) => col.notNull())
    .addColumn("updated_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updated_by", "jsonb", (col) => col.notNull())
    .execute();
  // What a request passes: its copy of the steps and their conditions, who
  // has passed which since it was made or started again, and when it reached
  // the step it's at. The copy is null for requests from before this, and
  // those the server a deploy behind still adds (ADR 0012), which read as the
  // default for good; and the time null for them, who count from when they
  // were made. That server leaves all three alone, and decides a request as
  // Approved or Declined on one approval, right while every Account is on the
  // default.
  await db.schema
    .alterTable("time_off")
    .addColumn("approval_steps", "jsonb", (col) =>
      col.check(
        sql`jsonb_typeof(approval_steps) = 'array' and jsonb_array_length(approval_steps) between 1 and 5`,
      ),
    )
    .addColumn("step_passes", "jsonb", (col) =>
      col
        .notNull()
        .defaultTo(sql`'[]'::jsonb`)
        .check(sql`jsonb_typeof(step_passes) = 'array'`),
    )
    .addColumn("at_step_since", "timestamptz")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("time_off")
    .dropColumn("at_step_since")
    .dropColumn("step_passes")
    .dropColumn("approval_steps")
    .execute();
  await db.schema.dropTable("approval_workflows").execute();
}
