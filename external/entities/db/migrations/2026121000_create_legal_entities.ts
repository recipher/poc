import { sql, type Kysely } from "kysely";

/** Holds the `id`, `name` and `email` strings an Author has. */
const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Entities' Legal Entities. `account_id` is the Account one belongs to,
  // fixed when it's added, or null for an Internal Legal Entity. No foreign
  // key: Accounts are Account's, and Entities keeps only a Copy of them.
  await db.schema
    .createTable("legal_entities")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("legal_name", "text", (col) => col.notNull())
    .addColumn("country", "text", (col) =>
      col.notNull().check(sql`country ~ '^[A-Z]{2}$'`),
    )
    .addColumn("registration_number", "text")
    .addColumn("account_id", "text")
    .addColumn("archived", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("version", "integer", (col) => col.notNull().defaultTo(1))
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("created_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("created_by")),
    )
    .addColumn("updated_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updated_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("updated_by")),
    )
    .execute();

  // A registration number is unique within its Country, ignoring case and
  // spaces, Archived Legal Entities included, as Worker's email index is.
  // None is stored as null, which never clashes.
  await sql`create unique index legal_entities_registration_number_key on legal_entities (country, lower(replace(registration_number, ' ', '')))`.execute(
    db,
  );
  // The list filters by whom a Legal Entity belongs to.
  await db.schema
    .createIndex("legal_entities_account_id_index")
    .on("legal_entities")
    .column("account_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("legal_entities").execute();
}
