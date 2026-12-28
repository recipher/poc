import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Files' read-only Copies (ADRs 0043, 0117), kept from Worker's, Account's
  // and Entities' Events: who is Connected to a Legal Entity, and what each
  // side is called. The emails, lowercased, are only for clearing those
  // people's cached lists. `archived` and the `version` an Event applies
  // over. No foreign keys, since any Copy can lag another, no check
  // constraints, since the publishers decide their values, and rows are
  // never deleted.
  const copy = (table: string) =>
    db.schema
      .createTable(table)
      .addColumn("id", "text", (col) => col.primaryKey())
      .addColumn("archived", "boolean", (col) => col.notNull())
      .addColumn("version", "integer", (col) => col.notNull());
  await copy("worker_copies")
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("email", "text")
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("account_id", "text")
    .addColumn("pay_group_id", "text")
    .execute();
  await copy("account_copies")
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("owner_email", "text")
    .addColumn("member_emails", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .execute();
  // A Legal Entity's Account is null when Internal.
  await copy("legal_entity_copies")
    .addColumn("legal_name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("account_id", "text")
    .addColumn("operations_team_id", "text")
    .addColumn("payroll_provider_id", "text")
    .execute();
  // A Pay group's Payroll provider is null when it follows its Legal
  // Entity's.
  await copy("pay_group_copies")
    .addColumn("legal_entity_id", "text", (col) => col.notNull())
    .addColumn("payroll_provider_id", "text")
    .execute();
  // A Payroll provider's Overseas basis (ADR 0118): the Country it was
  // judged for and the last day it's in force. Both null for none.
  await copy("payroll_provider_copies")
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("kind", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("member_emails", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .addColumn("overseas_basis_country", "text")
    .addColumn("overseas_basis_review_date", "date")
    .execute();
  await copy("operations_team_copies")
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("member_emails", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("operations_team_copies").execute();
  await db.schema.dropTable("payroll_provider_copies").execute();
  await db.schema.dropTable("pay_group_copies").execute();
  await db.schema.dropTable("legal_entity_copies").execute();
  await db.schema.dropTable("account_copies").execute();
  await db.schema.dropTable("worker_copies").execute();
}
