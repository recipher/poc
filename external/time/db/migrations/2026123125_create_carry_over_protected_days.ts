import { sql, type Kysely } from "kysely";

/** A ULID's shape, Crockford's base 32. */
const ulid = sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`;

/** Whole and half days, none below nothing. */
const halves = (column: string) =>
  sql.raw(`${column} >= 0 and ${column} * 2 = trunc(${column} * 2)`);

/** The carry sum before Protected days: what the old server writes. */
const carrySum = sql`case
  when left_over < 0 then case when deficit_carries then left_over else 0 end
  when cap is null then 0
  else least(left_over, cap)
end`;

/** The carry sum of what's left once the Protected days are filled. */
const carrySumAfterProtected = sql`case
  when left_over < 0 then case when deficit_carries then left_over else 0 end
  when cap is null then 0
  else least(left_over - protected_days, cap)
end`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Protected days (ADR 0085): a part of a Carry-over kept beyond its cap,
  // for one protecting Type, with its own use-by date. A newly Protected
  // part (`passing` false) is one of the rule's protecting Types, with the
  // Working days its Standing Time off covered in the closed year
  // (`covered`, of which `covered_in_weeks` were counted inside leave in
  // weeks when it was made), even when it kept nothing; it's the rule the
  // Carry-over stores. A part passing through (`passing` true) came from
  // the Carry-over before, keeping its use-by date, reason and reminded
  // mark, and covers nothing. `expiry_months` is the rule's, null for
  // good, as is `use_by`. Fixed again with its Carry-over, never deleted.
  // Expand only (ADR 0012): a new table the old server never reads.
  await db.schema
    .createTable("carry_over_protected_days")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("carry_over_id", "text", (col) =>
      col.notNull().references("carry_overs.id"),
    )
    .addColumn("protector_type_id", "text", (col) =>
      col.notNull().references("types.id"),
    )
    .addColumn("passing", "boolean", (col) => col.notNull())
    .addColumn("expiry_months", "smallint", (col) =>
      col.check(sql`expiry_months between 1 and 60`),
    )
    .addColumn("use_by", "date")
    .addColumn("covered", sql`numeric(5, 1)`, (col) =>
      col.check(halves("covered")),
    )
    .addColumn("covered_in_weeks", sql`numeric(5, 1)`, (col) =>
      col.check(halves("covered_in_weeks")),
    )
    .addColumn("days", sql`numeric(5, 1)`, (col) =>
      col.notNull().check(halves("days")),
    )
    // Null until the Worker is reminded this part is about to lapse.
    .addColumn("reminded_at", "timestamptz")
    .addCheckConstraint(
      "carry_over_protected_days_part_check",
      sql`case when passing
        then covered is null and covered_in_weeks is null
        else covered is not null and covered_in_weeks is not null
          and covered_in_weeks <= covered
      end`,
    )
    .addCheckConstraint(
      "carry_over_protected_days_expiry_check",
      sql`(expiry_months is null) = (use_by is null)`,
    )
    .execute();
  // One part for each protecting Type, and each passing through by its
  // use-by date.
  await sql`create unique index carry_over_protected_days_part_key on carry_over_protected_days (carry_over_id, protector_type_id, passing, coalesce(use_by, 'infinity'::date))`.execute(
    db,
  );

  // A Carry-over's Protected days in all, 0 for one made before this or
  // by the old server. Its days carried are the carry sum of what's left
  // once they're filled, or, as the old server writes them, of all that
  // was left. Expand only: the check allows more than it did.
  await db.schema
    .alterTable("carry_overs")
    .addColumn("protected_days", sql`numeric(5, 1)`, (col) =>
      col.notNull().defaultTo(0).check(halves("protected_days")),
    )
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_protected_days_left_check",
      sql`protected_days <= greatest(left_over, 0)`,
    )
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_carry_sum_check")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_carry_sum_check",
      sql`days = 0 or days = ${carrySum} or days = ${carrySumAfterProtected}`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_carry_sum_check")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_carry_sum_check",
      sql`days = 0 or days = ${carrySum}`,
    )
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_protected_days_left_check")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .dropColumn("protected_days")
    .execute();
  await db.schema.dropTable("carry_over_protected_days").execute();
}
