import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The contract for 2026121007's expand (ADR 0012): every stage has run
  // the backfill, and no server still running adds a Legal Entity without
  // a Payroll provider, so every Legal Entity has one.
  await db.schema
    .alterTable("legal_entities")
    .alterColumn("payroll_provider_id", (col) => col.setNotNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("legal_entities")
    .alterColumn("payroll_provider_id", (col) => col.dropNotNull())
    .execute();
}
