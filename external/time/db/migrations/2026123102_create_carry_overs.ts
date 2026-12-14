import { sql, type Kysely } from "kysely";

/** A ULID's shape, Crockford's base 32. */
const ulid = sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`;

/** Whole and half days. */
const halves = (column: string) =>
  sql.raw(`${column} * 2 = trunc(${column} * 2)`);

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Carry-over (ADR 0073): what one Worker's Leave year carried of one
  // Type that counts into the next, made by System when the year ends,
  // even when nothing carries. It holds the year's first and last days,
  // its anchor (the first day of the next, which it counts in), the rule
  // and the Allowance (a Leave year's, not pro-rated) of the Worker's
  // Effective Policy the day it was made, what was left (the closing
  // Balance) and the days carried, both signed, in halves. Fixed again,
  // by its own rule and Allowance, so no insert-only trigger; never
  // removed. `worker_id` has no foreign key, as `adjustments`. Expand only
  // (ADR 0012): a new table the old server never reads.
  await db.schema
    .createTable("carry_overs")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("year_first_day", "date", (col) => col.notNull())
    .addColumn("year_last_day", "date", (col) => col.notNull())
    .addColumn("anchor", "date", (col) => col.notNull())
    // The rule as it stood: the most days carried, null when nothing
    // carries; the months they last, null for good, only with a cap; and
    // whether a deficit carries over.
    .addColumn("cap", sql`numeric(4, 1)`, (col) =>
      col.check(sql`cap >= 0.5 and ${halves("cap")}`),
    )
    .addColumn("expiry_months", "smallint", (col) =>
      col.check(sql`expiry_months between 1 and 11`),
    )
    .addColumn("deficit_carries", "boolean", (col) => col.notNull())
    .addColumn("allowance", sql`numeric(4, 1)`, (col) =>
      col.notNull().check(sql`allowance >= 0 and ${halves("allowance")}`),
    )
    .addColumn("left_over", sql`numeric(5, 1)`, (col) =>
      col.notNull().check(halves("left_over")),
    )
    .addColumn("days", sql`numeric(5, 1)`, (col) =>
      col.notNull().check(halves("days")),
    )
    .addColumn("made_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    // Null until it's fixed again.
    .addColumn("fixed_at", "timestamptz")
    // Null until the Worker is reminded its days are about to lapse.
    .addColumn("reminded_at", "timestamptz")
    .addColumn("version", "integer", (col) => col.notNull().defaultTo(1))
    .addUniqueConstraint("carry_overs_worker_type_anchor_key", [
      "worker_id",
      "type_id",
      "anchor",
    ])
    .execute();
  // The rule kept whole: the year ends the day before its anchor; an
  // expiry only with a cap; and the days carried are the carry sum of what
  // was left by the rule, the lesser of it and the cap, nothing without
  // one, a deficit in full where the rule carries one, otherwise nothing.
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_year_check",
      sql`year_first_day <= year_last_day and anchor = year_last_day + 1`,
    )
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_rule_check",
      sql`expiry_months is null or cap is not null`,
    )
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_carry_sum_check",
      sql`days = case
        when left_over < 0 then case when deficit_carries then left_over else 0 end
        when cap is null then 0
        else least(left_over, cap)
      end`,
    )
    .execute();
  await sql`create index carry_overs_anchor_idx on carry_overs (anchor)`.execute(
    db,
  );

  // The day Carry-overs went live on this stage: the day this migration
  // ran, which the migrator does on deploy, so each stage goes live when
  // it's deployed there. No Leave year that ended before it gets one. One
  // row, ever.
  await db.schema
    .createTable("carry_over_go_live")
    .addColumn("go_live", "date", (col) => col.notNull())
    .execute();
  await sql`create unique index carry_over_go_live_one_row on carry_over_go_live ((true))`.execute(
    db,
  );
  await sql`insert into carry_over_go_live (go_live) values (current_date)`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("carry_over_go_live").execute();
  await db.schema.dropTable("carry_overs").execute();
}
