import { sql, type Kysely } from "kysely";

/** Holds the `id`, `name` and `email` strings an Author has. */
const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

/** A ULID, as every id is. */
const isUlid = sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`;

/** The first day of a month, which stands for the month. */
const isMonth = (column: string) => sql.raw(`extract(day from ${column}) = 1`);

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Bulk generation: one run of generating many Cycles' Schedules in the
  // background. Its scope is as its User chose it: every Legal Entity, one
  // (`legal_entity_id`), or one Pay group (`pay_group_id`). Each launch
  // counts up `launch`, so what an earlier one is still doing can be told
  // from the latest's, and sets `launched_at`, from which its time counts.
  await db.schema
    .createTable("bulk_generations")
    .addColumn("id", "text", (col) => col.primaryKey().check(isUlid))
    .addColumn("started_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("started_by")),
    )
    .addColumn("started_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("scope", "text", (col) => col.notNull())
    .addColumn("legal_entity_id", "text", (col) =>
      col.references("legal_entities.id"),
    )
    .addColumn("pay_group_id", "text", (col) => col.references("pay_groups.id"))
    .addColumn("from_month", "date", (col) =>
      col.notNull().check(isMonth("from_month")),
    )
    .addColumn("to_month", "date", (col) =>
      col.notNull().check(isMonth("to_month")),
    )
    .addColumn("launch", "integer", (col) =>
      col
        .notNull()
        .defaultTo(1)
        .check(sql`launch >= 1`),
    )
    .addColumn("launched_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("state", "text", (col) => col.notNull().defaultTo("running"))
    .addColumn("ended_at", "timestamptz")
    .addCheckConstraint(
      "bulk_generations_scope_check",
      sql`scope in ('all-legal-entities', 'legal-entity', 'pay-group')
        and (scope = 'legal-entity') = (legal_entity_id is not null)
        and (scope = 'pay-group') = (pay_group_id is not null)`,
    )
    .addCheckConstraint(
      "bulk_generations_months_check",
      sql`to_month >= from_month`,
    )
    // Ended exactly when it isn't running.
    .addCheckConstraint(
      "bulk_generations_state_check",
      sql`state in ('running', 'finished', 'stopped') and (state = 'running') = (ended_at is null)`,
    )
    .execute();
  // Each User may have one running.
  await sql`create unique index bulk_generations_one_running_key on bulk_generations ((started_by ->> 'id')) where state = 'running'`.execute(
    db,
  );

  // Each Cycle a Bulk generation covers, in the order it takes them, with
  // its first and last Pay periods' first days: a Supplementary cycle, held
  // to its own Pay group, or none for the Regular cycle. `outcome` is null
  // until it's done: `generated`, with its Generation; `refused`, with why;
  // or `skipped`, its Pay periods having all passed.
  await db.schema
    .createTable("bulk_generation_cycles")
    .addColumn("bulk_generation_id", "text", (col) =>
      col.notNull().references("bulk_generations.id"),
    )
    .addColumn("position", "integer", (col) => col.notNull())
    .addColumn("pay_group_id", "text", (col) =>
      col.notNull().references("pay_groups.id"),
    )
    .addColumn("supplementary_cycle_id", "text")
    .addColumn("from_first_day", "date", (col) => col.notNull())
    .addColumn("to_first_day", "date", (col) => col.notNull())
    .addColumn("outcome", "text")
    .addColumn("generation_id", "text", (col) =>
      col.unique().references("generations.id"),
    )
    .addColumn("refusal", "text")
    .addPrimaryKeyConstraint("bulk_generation_cycles_pkey", [
      "bulk_generation_id",
      "position",
    ])
    .addForeignKeyConstraint(
      "bulk_generation_cycles_supplementary_cycle_fkey",
      ["supplementary_cycle_id", "pay_group_id"],
      "supplementary_cycles",
      ["id", "pay_group_id"],
    )
    .addCheckConstraint(
      "bulk_generation_cycles_range_check",
      sql`to_first_day >= from_first_day`,
    )
    .addCheckConstraint(
      "bulk_generation_cycles_outcome_check",
      sql`(outcome is null or outcome in ('generated', 'refused', 'skipped'))
        and (outcome is not distinct from 'generated') = (generation_id is not null)
        and (outcome is not distinct from 'refused') = (refusal is not null)`,
    )
    .execute();
  // A Cycle once at most, the Regular cycle's null included.
  await sql`create unique index bulk_generation_cycles_cycle_key on bulk_generation_cycles (bulk_generation_id, pay_group_id, supplementary_cycle_id) nulls not distinct`.execute(
    db,
  );

  // Expand only (ADR 0012): a Generation may be a Bulk generation's, none
  // being one made by itself, as every one the server a deploy behind
  // writes is. Set on insert, as a Generation never changes.
  await db.schema
    .alterTable("generations")
    .addColumn("bulk_generation_id", "text", (col) =>
      col.references("bulk_generations.id"),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("generations")
    .dropColumn("bulk_generation_id")
    .execute();
  await db.schema.dropTable("bulk_generation_cycles").execute();
  await db.schema.dropTable("bulk_generations").execute();
}
