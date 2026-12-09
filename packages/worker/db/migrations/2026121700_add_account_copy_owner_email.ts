import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Account's Owner, by email, as Account's Events carry it, so that
  // Worker's drain and receiver can clear the Owners' cached Worker lists
  // (ADR 0035). Expand only (ADR 0012): nullable, since the old server never
  // writes it and Events announced before Owner emails lack it. A row gains
  // it with its Account's next Event.
  await db.schema
    .alterTable("account_copies")
    .addColumn("owner_email", "text")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("account_copies")
    .dropColumn("owner_email")
    .execute();
}
