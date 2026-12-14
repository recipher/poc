import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Whether a Timesheet day has been Corrected (ADR 0080): changed after
  // its Missing line, with a reason, and so Changed for good. Expand only
  // (ADR 0012): defaulting to false, so the server a deploy behind, which
  // never writes it, leaves it as it is.
  await db.schema
    .alterTable("timesheet_days")
    .addColumn("changed", "boolean", (col) => col.notNull().defaultTo(false))
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("timesheet_days").dropColumn("changed").execute();
}
