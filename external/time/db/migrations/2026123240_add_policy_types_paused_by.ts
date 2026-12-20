import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Types whose Standing Time off pauses a Type's Accrual (ADR 0097),
  // by id, never the Type itself: empty, pausing nothing, by default, so
  // existing rows and inserts by the server a deploy behind keep today's
  // behaviour (ADR 0012). Read only for a Type on Accrual.
  await db.schema
    .alterTable("policy_types")
    .addColumn("paused_by", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_paused_by_check",
      sql`array_ndims(paused_by) is null or (array_ndims(paused_by) = 1 and not type_id = any(paused_by))`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("policy_types").dropColumn("paused_by").execute();
}
