import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // How long a Policy makes each Working day of a Worker with no Working
  // pattern (ADR 0087), in minutes: more than 0, at most 24h, or null to
  // leave it to the layer above. The Default ships with 8h, and the check
  // keeps it from losing it. Expand only (ADR 0012): nullable, and the
  // server a deploy behind, which never writes it, only ever writes
  // Policies below the Default.
  await db.schema
    .alterTable("policies")
    .addColumn("standard_day_minutes", "integer", (col) =>
      col.check(sql`standard_day_minutes between 1 and 1440`),
    )
    .execute();
  await sql`
    update policies set standard_day_minutes = 480 where country is null
  `.execute(db);
  await db.schema
    .alterTable("policies")
    .addCheckConstraint(
      "policies_default_standard_day_check",
      sql`country is not null or standard_day_minutes is not null`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("policies")
    .dropConstraint("policies_default_standard_day_check")
    .execute();
  await db.schema
    .alterTable("policies")
    .dropColumn("standard_day_minutes")
    .execute();
}
