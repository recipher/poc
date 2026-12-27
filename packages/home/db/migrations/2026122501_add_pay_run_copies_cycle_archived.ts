import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): the old subscriber doesn't write it.
  await db.schema
    .alterTable("pay_run_copies")
    .addColumn("cycle_archived", "boolean", (col) =>
      col.notNull().defaultTo(false),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("pay_run_copies")
    .dropColumn("cycle_archived")
    .execute();
}
