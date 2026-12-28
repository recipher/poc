import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Who could open a Transfer at one moment (ADR 0115): access follows who
  // someone is now, so a list is kept of who they were then.
  await db.schema
    .createTable("transfer_openers")
    .addColumn("transfer_id", "text", (col) =>
      col.notNull().references("transfers.id"),
    )
    // The Transfer's `version` whose Change the list was made for.
    .addColumn("version", "integer", (col) => col.notNull())
    // Someone who is on both sides is on the list twice.
    .addColumn("side", "text", (col) =>
      col.notNull().check(sql`side in ('operations_team', 'counterparty')`),
    )
    .addColumn("email", "text", (col) => col.notNull())
    // Null when Files has never been told their name.
    .addColumn("name", "text")
    .addPrimaryKeyConstraint("transfer_openers_pkey", [
      "transfer_id",
      "version",
      "side",
      "email",
    ])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("transfer_openers").execute();
}
