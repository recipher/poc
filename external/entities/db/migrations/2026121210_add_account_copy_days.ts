import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // An Account's Closures (`{ date, name }`, `name` null when none) and
  // Worked Holidays (dates), as its Events carry them (ADR 0063), by date,
  // all years, which Schedules read. An Event without them means none, so
  // a row already held has none until the Account's next Event: no
  // backfill. Expand only (ADR 0012): a server a deploy behind never reads
  // them, and its writes leave them at their default.
  await db.schema
    .alterTable("account_copies")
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
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("account_copies")
    .dropColumn("closures")
    .dropColumn("worked_holidays")
    .execute();
}
