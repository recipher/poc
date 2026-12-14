import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What a Policy makes its Workers' Timesheet (ADR 0075): null to leave it
  // to the layer above, `off`, `optional`, or `required` from the day
  // `timesheet_from`, which only Required has. Expand only (ADR 0012):
  // nullable, so the server a deploy behind, which never writes them,
  // leaves them as they are. The Default Policy ships as Off.
  await db.schema
    .alterTable("policies")
    .addColumn("timesheet", "text", (col) =>
      col.check(sql`timesheet in ('off', 'optional', 'required')`),
    )
    .addColumn("timesheet_from", "date")
    .execute();
  await db.schema
    .alterTable("policies")
    .addCheckConstraint(
      "policies_timesheet_from_check",
      sql`(timesheet is not distinct from 'required') = (timesheet_from is not null)`,
    )
    .execute();
  await sql`
    update policies set timesheet = 'off' where country is null
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("policies")
    .dropConstraint("policies_timesheet_from_check")
    .execute();
  await db.schema
    .alterTable("policies")
    .dropColumn("timesheet")
    .dropColumn("timesheet_from")
    .execute();
}
