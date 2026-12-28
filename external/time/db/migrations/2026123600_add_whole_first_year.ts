import { type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Whether a Type counted per Leave year gives joiners the whole first one:
  // null leaves it to the layer above, off where none says. Existing rows,
  // and inserts by the server a deploy behind, keep today's behaviour (ADR
  // 0012). No check ties it to upfront Accrual: that server, writing over a
  // row, leaves this column as it was, and it's ignored while monthly.
  await db.schema
    .alterTable("policy_types")
    .addColumn("whole_first_year", "boolean")
    .execute();
  // And whether the Policy a Carry-over's year closed by did (ADR 0073).
  await db.schema
    .alterTable("carry_overs")
    .addColumn("whole_first_year", "boolean", (col) =>
      col.notNull().defaultTo(false),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("carry_overs")
    .dropColumn("whole_first_year")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("whole_first_year")
    .execute();
}
