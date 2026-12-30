import { type Kysely, sql } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // When what a Type counted per Leave year earns by Accrual can be taken
  // (ADR 0125): null leaves it to the layer above, as it's earned where none
  // says. Existing rows, and inserts by the server a deploy behind, keep
  // today's behaviour (ADR 0012). That server, writing over a row, leaves this
  // column as it was, and it's ignored while the Allowance is given upfront.
  await db.schema
    .alterTable("policy_types")
    .addColumn("can_be_taken", "text", (col) =>
      col.check(sql`can_be_taken in ('asEarned', 'nextYear')`),
    )
    .execute();
  // And what the Policy a Carry-over's year closed by said (ADR 0073): false
  // where it was as it's earned, or the Carry-over was made before this.
  await db.schema
    .alterTable("carry_overs")
    .addColumn("taken_next_year", "boolean", (col) =>
      col.notNull().defaultTo(false),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("carry_overs")
    .dropColumn("taken_next_year")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("can_be_taken")
    .execute();
}
