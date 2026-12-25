import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): new tables the old server never reads, and new
  // columns the old subscriber never writes, so nullable, or with a default.
  // A row gains them with its record's next Event, or when its App announces
  // it again (ADR 0045).
  //
  // No foreign keys, since any Copy can lag another, no check constraints,
  // since the owning Apps decide their values, and rows are never deleted.
  await db.schema
    .alterTable("worker_copies")
    .addColumn("name", "text")
    .addColumn("email", "text")
    .addColumn("country", "text")
    .addColumn("account_id", "text")
    .addColumn("pay_group_id", "text")
    .addColumn("start_date", "date")
    .addColumn("leaving_date", "date")
    .execute();
  for (const column of ["account_id", "start_date", "leaving_date"]) {
    await db.schema
      .createIndex(`worker_copies_${column}_idx`)
      .on("worker_copies")
      .column(column)
      .execute();
  }
  await db.schema
    .createIndex("worker_copies_lower_email_idx")
    .on("worker_copies")
    .expression(sql`lower(email)`)
    .execute();

  // The Owner and Account members, by email as a key.
  await db.schema
    .alterTable("account_copies")
    .addColumn("name", "text")
    .addColumn("owner_email", "text")
    .addColumn("member_emails", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .execute();

  // Entities' Legal Entities, Internal ones with no Account, and Pay groups.
  await db.schema
    .createTable("legal_entity_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("legal_name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("account_id", "text")
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex("legal_entity_copies_account_id_idx")
    .on("legal_entity_copies")
    .column("account_id")
    .execute();
  await db.schema
    .createTable("pay_group_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("legal_entity_id", "text", (col) => col.notNull())
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex("pay_group_copies_legal_entity_id_idx")
    .on("pay_group_copies")
    .column("legal_entity_id")
    .execute();

  // Track's Pay runs, each with its active Milestones, as Track's Events
  // carry them: `[{ id, name, plannedDate, state, position }]`.
  await db.schema
    .createTable("pay_run_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("pay_group_id", "text", (col) => col.notNull())
    .addColumn("cycle_kind", "text", (col) => col.notNull())
    .addColumn("pay_date", "date", (col) => col.notNull())
    .addColumn("status", "text", (col) => col.notNull())
    .addColumn("milestones", "jsonb", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex("pay_run_copies_pay_group_id_idx")
    .on("pay_run_copies")
    .column("pay_group_id")
    .execute();
  await db.schema
    .createIndex("pay_run_copies_status_pay_date_idx")
    .on("pay_run_copies")
    .columns(["status", "pay_date"])
    .execute();

  // Each User's ListObjects answers (ADR 0035), one row per User, relation
  // and type (`@poc/fga/server`'s `listCache`). `home_app` needs no `DELETE`
  // on it: clearing an answer sets its `fetched_at` to the epoch.
  await db.schema
    .createTable("list_cache")
    // Lowercased, as FGA knows the User.
    .addColumn("email", "text", (col) => col.notNull())
    .addColumn("type", "text", (col) => col.notNull())
    .addColumn("relation", "text", (col) => col.notNull())
    .addColumn("ids", sql`text[]`, (col) => col.notNull())
    .addColumn("fetched_at", "timestamptz", (col) => col.notNull())
    .addPrimaryKeyConstraint("list_cache_pkey", ["email", "type", "relation"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  for (const table of [
    "list_cache",
    "pay_run_copies",
    "pay_group_copies",
    "legal_entity_copies",
  ]) {
    await db.schema.dropTable(table).execute();
  }
  await db.schema
    .alterTable("account_copies")
    .dropColumn("member_emails")
    .dropColumn("owner_email")
    .dropColumn("name")
    .execute();
  // Dropping a column drops its index.
  await db.schema
    .alterTable("worker_copies")
    .dropColumn("leaving_date")
    .dropColumn("start_date")
    .dropColumn("pay_group_id")
    .dropColumn("account_id")
    .dropColumn("country")
    .dropColumn("email")
    .dropColumn("name")
    .execute();
}
