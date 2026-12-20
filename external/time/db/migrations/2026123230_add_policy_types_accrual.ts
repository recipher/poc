import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Null leaves Accrual to the layer above, upfront where none sets it.
  // Existing rows and inserts by the server a deploy behind keep today's
  // behaviour (ADR 0012).
  await db.schema
    .alterTable("policy_types")
    .addColumn("accrual", "text", (col) =>
      col.check(sql`accrual in ('upfront', 'monthly')`),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("policy_types").dropColumn("accrual").execute();
}
