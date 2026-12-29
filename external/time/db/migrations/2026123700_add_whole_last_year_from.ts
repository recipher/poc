import { type Kysely, sql } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // From which Leave year a Type counted per Leave year gives leavers the
  // whole of their last, or `off`: null leaves it to the layer above, off
  // where none says. Existing rows, and inserts by the server a deploy behind,
  // keep today's behaviour (ADR 0012). No check ties it to upfront Accrual:
  // that server, writing over a row, leaves this column as it was, and it's
  // ignored while monthly.
  await db.schema
    .alterTable("policy_types")
    .addColumn("whole_last_year_from", "text", (col) =>
      col.check(
        sql`whole_last_year_from in ('off', 'first', 'second', 'third')`,
      ),
    )
    .execute();
  // And what the Policy a Carry-over's year closed by said (ADR 0073): null
  // where it was off, or the Carry-over was made before this.
  await db.schema
    .alterTable("carry_overs")
    .addColumn("whole_last_year_from", "text", (col) =>
      col.check(sql`whole_last_year_from in ('first', 'second', 'third')`),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("carry_overs")
    .dropColumn("whole_last_year_from")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("whole_last_year_from")
    .execute();
}
