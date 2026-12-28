import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // One sending of files between an Operations team and one Counterparty. It
  // has a Legal Entity, whose team now is the one that sees it, or else an
  // Operations team of its own, or neither until it's given one. None of
  // the three is a foreign key, since they're Copies, which can lag.
  await db.schema
    .createTable("transfers")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("version", "integer", (col) => col.notNull())
    // `out` from our Operations team, `in` to it.
    .addColumn("direction", "text", (col) =>
      col.notNull().check(sql`direction in ('out', 'in')`),
    )
    // Named as FGA names the type.
    .addColumn("counterparty_type", "text", (col) =>
      col
        .notNull()
        .check(
          sql`counterparty_type in ('payroll_provider', 'account', 'worker')`,
        ),
    )
    .addColumn("counterparty_id", "text", (col) => col.notNull())
    .addColumn("legal_entity_id", "text")
    .addColumn("operations_team_id", "text")
    .addColumn("title", "text", (col) => col.notNull())
    .addColumn("message", "text")
    .addColumn("status", "text", (col) =>
      col
        .notNull()
        .check(
          sql`status in ('checking', 'available', 'refused', 'recalled', 'expired', 'erased')`,
        ),
    )
    // The last day, in UK time, that its files can be downloaded (ADR 0113).
    .addColumn("expires_on", "date", (col) => col.notNull())
    // Who sent it, as they were then, and when.
    .addColumn("sent_by", "jsonb", (col) => col.notNull())
    .addColumn("sent_at", "timestamptz", (col) => col.notNull())
    .addCheckConstraint(
      "transfers_one_owner_check",
      sql`legal_entity_id is null or operations_team_id is null`,
    )
    .execute();
  await db.schema
    .createIndex("transfers_sent_at_idx")
    .on("transfers")
    .columns(["sent_at", "id"])
    .execute();
  await db.schema
    .createIndex("transfers_legal_entity_id_idx")
    .on("transfers")
    .column("legal_entity_id")
    .execute();

  await db.schema
    .createTable("transfer_files")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("transfer_id", "text", (col) =>
      col.notNull().references("transfers.id"),
    )
    .addColumn("position", "integer", (col) => col.notNull())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("kind", "text", (col) =>
      col
        .notNull()
        .check(
          sql`kind in ('payroll_input', 'payroll_result', 'payslip', 'contract', 'identity_document', 'bank_details', 'other')`,
        ),
    )
    .addColumn("format", "text", (col) => col.notNull())
    // In bytes.
    .addColumn("size", "integer", (col) => col.notNull())
    // In base64, as storage checked it.
    .addColumn("sha256", "text", (col) => col.notNull())
    // Its random key in the bucket. A file is only ever in one Transfer.
    .addColumn("storage_key", "text", (col) => col.notNull().unique())
    .addUniqueConstraint("transfer_files_position_key", [
      "transfer_id",
      "position",
    ])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("transfer_files").execute();
  await db.schema.dropTable("transfers").execute();
}
