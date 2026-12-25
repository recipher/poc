import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Policy may start each Worker's Leave year on their Start date, or up
  // to eleven whole months after it (ADR 0104). It wins where set; the
  // Default Policy keeps a day and month beside it, unread, so that its
  // check stands and the server a deploy behind still reads one (ADR 0012).
  await db.schema
    .alterTable("policies")
    .addColumn("leave_year_months_after_start", "smallint", (col) =>
      col.check(sql`leave_year_months_after_start between 0 and 11`),
    )
    .execute();
  // What a closed Leave year started on: those months, or null for a fixed
  // day and month, as for every one closed before this or by the server a
  // deploy behind. One that has them is redrawn when the Start date is
  // corrected. For a year cut down (ADR 0106), the carry-over rule it would
  // end by were it whole, which it goes back to if it's redrawn as one.
  await db.schema
    .alterTable("carry_overs")
    .addColumn("months_after_start", "smallint", (col) =>
      col.check(sql`months_after_start between 0 and 11`),
    )
    .addColumn("whole_rule", "jsonb")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_whole_rule_check",
      sql`whole_rule is null or cut_from_first_day is not null`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // Its check goes with `whole_rule`.
  await db.schema
    .alterTable("carry_overs")
    .dropColumn("months_after_start")
    .dropColumn("whole_rule")
    .execute();
  await db.schema
    .alterTable("policies")
    .dropColumn("leave_year_months_after_start")
    .execute();
}
