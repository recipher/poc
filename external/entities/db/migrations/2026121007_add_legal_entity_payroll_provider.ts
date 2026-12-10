import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Who runs the Legal Entity's payroll. Nullable for now, so the server a
  // deploy behind can still add one without it (ADR 0012): a later deploy
  // makes it required, once the backfill has given every one a provider.
  await db.schema
    .alterTable("legal_entities")
    .addColumn("payroll_provider_id", "text", (col) =>
      col.references("payroll_providers.id"),
    )
    .execute();

  // A Payroll provider's Legal Entities, for its Used by tab.
  await db.schema
    .createIndex("legal_entities_payroll_provider_id_idx")
    .on("legal_entities")
    .column("payroll_provider_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("legal_entities")
    .dropColumn("payroll_provider_id")
    .execute();
}
