import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Time's read-only Copy of Account's Accounts, kept up to date by
  // Account's Events: Worker's Account columns (its Owner and members, by
  // email as a key, whose cached Worker lists an Event clears), its Region,
  // and its Closures (`{ date, name }`, `name` null when none) and Worked
  // Holidays (dates), as its Events carry them (ADR 0063), where an Event
  // without a list means none. `archived` and the `version` an Event
  // applies over. No foreign keys, and rows are never deleted.
  await db.schema
    .createTable("account_copies")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("region", "text")
    .addColumn("owner_email", "text")
    .addColumn("member_emails", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .addColumn("closures", "jsonb", (col) =>
      col
        .notNull()
        .defaultTo(sql`'[]'::jsonb`)
        .check(sql`jsonb_typeof(closures) = 'array'`),
    )
    .addColumn("worked_holidays", "jsonb", (col) =>
      col
        .notNull()
        .defaultTo(sql`'[]'::jsonb`)
        .check(sql`jsonb_typeof(worked_holidays) = 'array'`),
    )
    .addColumn("archived", "boolean", (col) => col.notNull())
    .addColumn("version", "integer", (col) => col.notNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("account_copies").execute();
}
