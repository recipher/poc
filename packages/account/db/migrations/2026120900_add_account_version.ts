import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): the default lets the old server, which doesn't
  // know the column, keep inserting. Every real change bumps it, and Copies
  // apply an Event only when its `version` is higher than theirs.
  await db.schema
    .alterTable("accounts")
    .addColumn("version", "integer", (col) => col.notNull().defaultTo(1))
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("accounts").dropColumn("version").execute();
}
