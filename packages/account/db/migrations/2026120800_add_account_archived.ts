import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): the default lets the old server, which doesn't
  // know the column, keep inserting, and leaves every existing Account in
  // use. Archived is separate from status, and reversible.
  await db.schema
    .alterTable("accounts")
    .addColumn("archived", "boolean", (col) => col.notNull().defaultTo(false))
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("accounts").dropColumn("archived").execute();
}
