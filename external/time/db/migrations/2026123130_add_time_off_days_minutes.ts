import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each counted day's minutes beside its day count (ADR 0086): its length,
  // or the Half day's share of it, fixed when counted. Expand only (ADR
  // 0012): nullable, as the server a deploy behind writes no minutes; the
  // next migration backfills them and the contract deploy makes them not
  // null.
  await db.schema
    .alterTable("time_off_days")
    .addColumn("minutes", "integer", (col) =>
      col.check(sql`minutes between 0 and 1440`),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("time_off_days").dropColumn("minutes").execute();
}
