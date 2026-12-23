import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Account's Owner and Account members, by email as a key, as its
  // Events carry them (ADR 0062): whose cached Pay runs lists an Account
  // Event clears, the ones before read from here. Expand only (ADR 0012):
  // nullable and defaulted, so the old server's inserts still land. Rows
  // held already fill in from the Account's next Event.
  await db.schema
    .alterTable("account_copies")
    .addColumn("owner_email", "text")
    .addColumn("member_emails", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("account_copies")
    .dropColumn("member_emails")
    .dropColumn("owner_email")
    .execute();
}
