import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Account's members, by email as a key, as Account's Events carry
  // them, so that Worker's drain clears the cached Worker lists of its
  // Workforce managers, who see its Workers (ADRs 0035, 0062). Expand only
  // (ADR 0012): it defaults to none, as the old server never writes it and
  // Events announced before Accounts had members lack them. A row gains them
  // with its Account's next Event that carries them.
  await db.schema
    .alterTable("account_copies")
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
    .execute();
}
