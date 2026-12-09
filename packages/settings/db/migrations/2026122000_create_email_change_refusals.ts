import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each `Email change requested` Settings refused (ADR 0042), under the
  // request's id, kept for good, so one delivered again once its refusal
  // has left the outbox is neither started nor refused a second time.
  // Expand only (ADR 0012): Settings a deploy behind records none.
  await db.schema
    .createTable("email_change_refusals")
    // The request's ULID, which `Email change refused` carries as its `id`.
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("reason", "text", (col) => col.notNull())
    .addColumn("refused_at", "timestamptz", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("email_change_refusals").execute();
}
