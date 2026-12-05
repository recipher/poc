import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The contract step after `2026120600_add_account_country` (ADR 0012): once
  // every server writes a country, an Account must say its own rather than
  // quietly getting GB. Ship it only in a deploy after the one that added
  // the column.
  await db.schema
    .alterTable("accounts")
    .alterColumn("country", (col) => col.dropDefault())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("accounts")
    .alterColumn("country", (col) => col.setDefault("GB"))
    .execute();
}
