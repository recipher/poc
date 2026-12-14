import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Carry-over keeps its year's Floating Holidays beside its Allowance
  // (ADR 0078): how many joined its Type's Entitlement that year, or null
  // where its Type's Holidays were Fixed, read as none. Expand only
  // (ADR 0012): nullable, with no backfill, so every Carry-over made before
  // this, and any the server a deploy behind makes, reads as Fixed.
  await db.schema
    .alterTable("carry_overs")
    .addColumn("floating_holidays", "integer", (col) =>
      col.check(sql`floating_holidays >= 0`),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("carry_overs")
    .dropColumn("floating_holidays")
    .execute();
}
