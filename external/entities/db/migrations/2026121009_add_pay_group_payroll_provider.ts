import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Pay group's own Payroll provider, if it names one. None means it
  // follows its Legal Entity's (ADR 0050), so it stays nullable for good.
  await db.schema
    .alterTable("pay_groups")
    .addColumn("payroll_provider_id", "text", (col) =>
      col.references("payroll_providers.id"),
    )
    .execute();

  // The Pay groups that name a Payroll provider, for its Used by tab.
  await db.schema
    .createIndex("pay_groups_payroll_provider_id_idx")
    .on("pay_groups")
    .column("payroll_provider_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("pay_groups")
    .dropColumn("payroll_provider_id")
    .execute();
}
