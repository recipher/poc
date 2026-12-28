import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What an Operations team asks one Counterparty to send. It's about a Legal
  // Entity, whose team now is the one that sees it, or else it has an
  // Operations team of its own. None of the three is a foreign key, since
  // they're Copies, which can lag.
  await db.schema
    .createTable("file_requests")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("version", "integer", (col) => col.notNull())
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
    // The File kinds wanted: at least one.
    .addColumn("kinds", sql`text[]`, (col) =>
      col
        .notNull()
        .check(
          sql`cardinality(kinds) > 0 and kinds <@ array['payroll_input', 'payroll_result', 'payslip', 'contract', 'identity_document', 'bank_details', 'other']`,
        ),
    )
    // The last day, in UK time, before it's overdue, if it has one.
    .addColumn("due_on", "date")
    .addColumn("status", "text", (col) =>
      col.notNull().check(sql`status in ('open', 'completed', 'cancelled')`),
    )
    // Who asked, as they were then, and when.
    .addColumn("asked_by", "jsonb", (col) => col.notNull())
    .addColumn("asked_at", "timestamptz", (col) => col.notNull())
    // When it was Completed or Cancelled, which its six years run from.
    .addColumn("closed_at", "timestamptz")
    .addCheckConstraint(
      "file_requests_one_owner_check",
      sql`(legal_entity_id is null) <> (operations_team_id is null)`,
    )
    .addCheckConstraint(
      "file_requests_closed_at_check",
      sql`(status = 'open') = (closed_at is null)`,
    )
    .execute();
  await db.schema
    .createIndex("file_requests_counterparty_idx")
    .on("file_requests")
    .columns(["counterparty_type", "counterparty_id"])
    .execute();
  await db.schema
    .createIndex("file_requests_legal_entity_id_idx")
    .on("file_requests")
    .column("legal_entity_id")
    .execute();

  // The one a Transfer sent to us answers, if any.
  await db.schema
    .alterTable("transfers")
    .addColumn("file_request_id", "text", (col) =>
      col.references("file_requests.id"),
    )
    .execute();
  await db.schema
    .createIndex("transfers_file_request_id_idx")
    .on("transfers")
    .column("file_request_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("transfers")
    .dropColumn("file_request_id")
    .execute();
  await db.schema.dropTable("file_requests").execute();
}
