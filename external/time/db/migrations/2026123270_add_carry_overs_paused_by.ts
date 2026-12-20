import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Types whose Standing Time off paused its Type's Accrual when a
  // Carry-over was fixed (ADR 0097, ADR 0098), by id: empty, pausing
  // nothing, by default, as one made before this, or by the server a
  // deploy behind, reads (ADR 0012).
  await db.schema
    .alterTable("carry_overs")
    .addColumn("paused_by", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_paused_by_check",
      sql`array_ndims(paused_by) is null or array_ndims(paused_by) = 1`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("carry_overs").dropColumn("paused_by").execute();
}
