import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Who asked for an Email change from a Worker or Account, the Author that
  // `Email change requested` carries (ADR 0042): null for a change the User
  // started themselves, and for every change from before. Expand only (ADR
  // 0012): Settings a deploy behind writes no asker.
  await db.schema
    .alterTable("email_changes")
    .addColumn("asked_by", "jsonb")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("email_changes").dropColumn("asked_by").execute();
}
