import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Legal Entity's Closures (`{ date, name }`, `name` null when none) and
  // Worked Holidays (dates) in Time's Copy, as Entities' Legal Entity
  // Events carry them, which a Worker's Working days now take (ADR 0082).
  // Expand only (ADR 0012): defaulting to none, so every row held reads as
  // having none until an Event or `npm run announce` fills it, and the
  // server a deploy behind, which never writes them, leaves them as none.
  await db.schema
    .alterTable("legal_entity_copies")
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
    .alterTable("legal_entity_copies")
    .dropColumn("worked_holidays")
    .dropColumn("closures")
    .execute();
}
