import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // When it became Available, or null if it never has: its receiving side
  // learns of it only then, whatever its status becomes later.
  await db.schema
    .alterTable("transfers")
    .addColumn("available_at", "timestamptz")
    .execute();
  await sql`
    update transfers set available_at = history.at
    from history
    where history.record_kind = 'transfer'
      and history.record_id = transfers.id
      and history.after ->> 'status' = 'available'
  `.execute(db);
  // One Counterparty's, newest first.
  await db.schema
    .createIndex("transfers_counterparty_idx")
    .on("transfers")
    .columns(["counterparty_type", "counterparty_id", "sent_at", "id"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex("transfers_counterparty_idx").execute();
  await db.schema.alterTable("transfers").dropColumn("available_at").execute();
}
