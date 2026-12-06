import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): an Account's Owner becomes a User, known by
  // their email (ADR 0017). Nullable, so the old server, which doesn't know
  // the column, keeps inserting, and not unique, as one User can own many
  // Accounts. The old free-text `owner` stays, but nullable, so the new
  // server can stop writing it. A later deploy backfills `owner_email`, makes
  // it not null and drops `owner`.
  await db.schema
    .alterTable("accounts")
    .addColumn("owner_email", "text")
    .execute();
  await db.schema
    .alterTable("accounts")
    .alterColumn("owner", (col) => col.dropNotNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("accounts")
    .alterColumn("owner", (col) => col.setNotNull())
    .execute();
  await db.schema.alterTable("accounts").dropColumn("owner_email").execute();
}
