import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Why its sending side took it back, for that side and Administrators
  // alone (ADR 0115): kept here and never in its History, so there's one
  // place to hide them, and one to clear.
  await db.schema
    .alterTable("transfers")
    .addColumn("recall_reason", "text", (col) =>
      col.check(
        sql`recall_reason in ('wrong_recipient', 'wrong_file', 'no_longer_needed')`,
      ),
    )
    .addColumn("recall_note", "text")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("transfers")
    .dropColumn("recall_note")
    .dropColumn("recall_reason")
    .execute();
}
