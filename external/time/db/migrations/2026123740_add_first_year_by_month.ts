import { type Kysely, sql } from "kysely";

const tables = ["policy_types", "carry_overs"] as const;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What a Type counted per Leave year gives joiners for each full month of
  // their first, and the most, in place of a share of it; and what the Policy a
  // Carry-over's year closed by did (ADR 0073). Null for none, as existing rows
  // and inserts by the server a deploy behind are (ADR 0012). A Policy's counts
  // only where whole_first_year is false, which that server reads as a share.
  // No check ties them to a row's unit or to upfront Accrual: that server,
  // writing over a row, leaves these as they were. They're ignored then, but for
  // a Type switched between days and calendar days, which keeps the figures.
  for (const table of tables) {
    await db.schema
      .alterTable(table)
      .addColumn("first_year_month_amount", sql`numeric(4, 1)`, (col) =>
        col.check(
          sql`first_year_month_amount > 0 and first_year_month_amount * 2 = trunc(first_year_month_amount * 2)`,
        ),
      )
      .addColumn("first_year_month_minutes", "integer", (col) =>
        col.check(sql`first_year_month_minutes > 0`),
      )
      .addColumn("first_year_most", sql`numeric(4, 1)`, (col) =>
        col.check(sql`first_year_most * 2 = trunc(first_year_most * 2)`),
      )
      .addColumn("first_year_most_minutes", "integer")
      .execute();
    await db.schema
      .alterTable(table)
      .addCheckConstraint(
        `${table}_first_year_by_month_check`,
        sql`
          (first_year_month_amount is null) = (first_year_most is null)
          and (first_year_month_minutes is null) = (first_year_most_minutes is null)
          and (first_year_month_amount is null or first_year_month_minutes is null)
          and coalesce(first_year_most >= first_year_month_amount, true)
          and coalesce(first_year_most_minutes >= first_year_month_minutes, true)
        `,
      )
      .execute();
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  for (const table of tables) {
    await db.schema
      .alterTable(table)
      .dropConstraint(`${table}_first_year_by_month_check`)
      .execute();
    await db.schema
      .alterTable(table)
      .dropColumn("first_year_most_minutes")
      .dropColumn("first_year_most")
      .dropColumn("first_year_month_minutes")
      .dropColumn("first_year_month_amount")
      .execute();
  }
}
