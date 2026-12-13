import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The day an Open Absence's counted days are written through, its last
  // write: the days since are worked out when read (ADR 0066). Null for
  // Time off with a last day, whose rows cover its whole span. Expand only
  // (ADR 0012): a nullable column the old server never writes, and it
  // never writes Open Absence.
  await db.schema
    .alterTable("time_off")
    .addColumn("counted_to", "date")
    .execute();
  await db.schema
    .alterTable("time_off")
    .addCheckConstraint(
      "time_off_counted_to_check",
      sql`counted_to is null or last_day is null`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("time_off").dropColumn("counted_to").execute();
}
