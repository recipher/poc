import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): nullable columns the old server neither writes
  // nor reads, so its inserts leave them null.
  //
  // A Legal Entity's and a Payroll provider's optional Region within its
  // Country, by its ISO 3166-2 code (`GB-SCT`). The check holds the code's
  // shape only, not that it's the Country's: the old server, or a rollback,
  // can change the Country without knowing the Region, and the App checks
  // the pair as it saves.
  for (const table of ["legal_entities", "payroll_providers"]) {
    await db.schema
      .alterTable(table)
      .addColumn("region", "text", (col) =>
        col.check(sql`region ~ '^[A-Z]{2}-[A-Z0-9]{1,3}$'`),
      )
      .execute();
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  for (const table of ["payroll_providers", "legal_entities"]) {
    await db.schema.alterTable(table).dropColumn("region").execute();
  }
}
