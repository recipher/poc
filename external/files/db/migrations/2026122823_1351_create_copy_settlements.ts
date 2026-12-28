import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Whose copies of a Misdelivery an Administrator has settled outside Files
  // (ADR 0115), for someone who won't confirm in it that they deleted them.
  await db.schema
    .createTable("transfer_copy_settlements")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("transfer_id", "text", (col) =>
      col.notNull().references("transfers.id"),
    )
    .addColumn("at", "timestamptz", (col) => col.notNull())
    // Whose copies, by their Auth0 id, with their name and email as they were
    // at their last Download.
    .addColumn("user_id", "text", (col) => col.notNull())
    .addColumn("user_name", "text", (col) => col.notNull())
    .addColumn("user_email", "text", (col) => col.notNull())
    // The Administrator, as they were then.
    .addColumn("settled_by", "jsonb", (col) => col.notNull())
    // How, which Files requires. Clearable, as it may name someone, so
    // nothing requires it here.
    .addColumn("note", "text")
    // Each person's are settled once.
    .addUniqueConstraint("transfer_copy_settlements_person_key", [
      "transfer_id",
      "user_id",
    ])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("transfer_copy_settlements").execute();
}
