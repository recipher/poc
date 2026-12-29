import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The newest version of its template an Administrator has dealt with since
  // the Policy was adopted (ADR 0120): null for none. The server a deploy
  // behind knows neither this nor `template_code`, so a removed Policy it
  // adds again keeps both as they were (ADR 0012).
  await db.schema
    .alterTable("policies")
    .addColumn("template_dealt_with", "integer", (col) =>
      col.check(sql`template_dealt_with >= 1`),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("policies")
    .dropColumn("template_dealt_with")
    .execute();
}
