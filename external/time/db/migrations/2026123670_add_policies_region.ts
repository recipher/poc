import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Region a Policy is for (ADR 0121), by its ISO 3166-2 code, which
  // starts with its Country's: null for the Default, a Country's and an
  // Account's for a whole Country, as every row there is. Expand only (ADR
  // 0012): the server a deploy behind doesn't know the column and would read
  // a Region's Policy as its Country's, so nothing writes one until every
  // read leaves them out.
  await db.schema
    .alterTable("policies")
    .addColumn("region", "text")
    .execute();
  await db.schema
    .alterTable("policies")
    .addCheckConstraint(
      "policies_region_check",
      sql`region is null or (country is not null
        and region ~ '^[A-Z]{2}-[A-Z0-9]{1,3}$'
        and left(region, 2) = country)`,
    )
    .execute();

  // One Policy per Country and one per Account in it, as before, among those
  // for no Region; and one per Region, and per Account in it.
  await db.schema.dropIndex("policies_country_key").execute();
  await db.schema.dropIndex("policies_account_key").execute();
  await sql`create unique index policies_country_key on policies (country) where country is not null and account_id is null and region is null`.execute(
    db,
  );
  await sql`create unique index policies_account_key on policies (country, account_id) where account_id is not null and region is null`.execute(
    db,
  );
  await sql`create unique index policies_region_key on policies (region) where region is not null and account_id is null`.execute(
    db,
  );
  await sql`create unique index policies_region_account_key on policies (region, account_id) where region is not null and account_id is not null`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // Refused while there's a Policy for a Region, which without the column
  // would be its Country's.
  await db.schema
    .alterTable("policies")
    .addCheckConstraint("policies_no_region_check", sql`region is null`)
    .execute();
  // Drops the checks and the indexes that name it too.
  await db.schema.alterTable("policies").dropColumn("region").execute();
  await sql`create unique index policies_country_key on policies (country) where country is not null and account_id is null`.execute(
    db,
  );
  await sql`create unique index policies_account_key on policies (country, account_id) where account_id is not null`.execute(
    db,
  );
}
