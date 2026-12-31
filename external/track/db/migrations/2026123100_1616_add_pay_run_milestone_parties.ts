import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The kinds of Party to each Milestone, as its Schedule's Event carries
  // them. Expand only (ADR 0012): nullable, so the old server's inserts
  // still land. Null means Track doesn't know them, not that it has none.
  await db.schema
    .alterTable("pay_run_milestones")
    .addColumn("parties", sql`text[]`)
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("pay_run_milestones")
    .dropColumn("parties")
    .execute();
}
