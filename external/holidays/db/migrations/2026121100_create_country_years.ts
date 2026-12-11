import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each Country-year's snapshot version (ADR 0055): every write to a
  // Country-year's Holidays, a Sync's Country merge or an Administrator's,
  // locks its row and bumps it in its own transaction, so the snapshots it
  // announces are ordered as their writes committed. A row means the
  // Country-year has been announced, even with no Holidays.
  await db.schema
    .createTable("country_years")
    .addColumn("country", "text", (col) => col.notNull())
    .addColumn("year", "integer", (col) => col.notNull())
    .addColumn("version", "integer", (col) =>
      col.notNull().check(sql`version >= 1`),
    )
    .addPrimaryKeyConstraint("country_years_pkey", ["country", "year"])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("country_years").execute();
}
