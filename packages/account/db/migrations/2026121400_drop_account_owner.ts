import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Contract (ADR 0012), once every stage runs a server that writes
  // `owner_email` and never reads `owner` (ADR 0017). An Account still
  // without an Owner email, written a deploy behind, gets one made from its
  // old owner name: its letters, lower case, at recipher.co.uk.
  await sql`
    update accounts
    set owner_email = lower(regexp_replace(owner, '[^A-Za-z]', '', 'g')) || '@recipher.co.uk'
    where owner_email is null
  `.execute(db);
  await db.schema
    .alterTable("accounts")
    .alterColumn("owner_email", (col) => col.setNotNull())
    .execute();
  await db.schema.alterTable("accounts").dropColumn("owner").execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // The old owner names are gone: `owner` comes back empty, as the expand
  // half left it for the Accounts it wrote.
  await db.schema.alterTable("accounts").addColumn("owner", "text").execute();
  await db.schema
    .alterTable("accounts")
    .alterColumn("owner_email", (col) => col.dropNotNull())
    .execute();
}
