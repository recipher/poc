import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): nullable columns the old server neither writes
  // nor reads, so its inserts leave them null.
  //
  // A Worker's optional Region within its Country, by its ISO 3166-2 code
  // (`GB-SCT`). The check holds the code's shape only, not that it's the
  // Country's: the old server, or a rollback, can change the Country
  // without knowing the Region, and the App checks the pair as it saves.
  await db.schema
    .alterTable("workers")
    .addColumn("region", "text", (col) =>
      col.check(sql`region ~ '^[A-Z]{2}-[A-Z0-9]{1,3}$'`),
    )
    .execute();
  // The Copy's, as Account's Events carry it: no check, as Account decides
  // its values.
  await db.schema
    .alterTable("account_copies")
    .addColumn("region", "text")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("account_copies").dropColumn("region").execute();
  await db.schema.alterTable("workers").dropColumn("region").execute();
}
