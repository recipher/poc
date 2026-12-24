import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // When a Type began counting per Leave year in a Policy's stack, or for
  // a Worker after moving Country or Account or their Account changing
  // Archived state (ADR 0073, amended): `makeCarryOvers` makes no
  // Carry-over out of a Leave year that ended before that day. Nothing
  // already counting before this migration has a row, so it keeps its
  // Carry-overs as go-live allows. Expand only (ADR 0012): new tables and
  // a nullable column the old server never reads.
  await db.schema
    .createTable("policy_type_counting_since")
    .addColumn("policy_id", "text", (col) =>
      col.notNull().references("policies.id"),
    )
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("since", "date", (col) => col.notNull())
    .addPrimaryKeyConstraint("policy_type_counting_since_pkey", [
      "policy_id",
      "type_id",
    ])
    .execute();

  // `worker_id` has no foreign key, as `carry_overs` and `adjustments`.
  await db.schema
    .createTable("worker_type_counting_since")
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("since", "date", (col) => col.notNull())
    .addPrimaryKeyConstraint("worker_type_counting_since_pkey", [
      "worker_id",
      "type_id",
    ])
    .execute();

  // When an Archived Type was last restored: null for one never restored
  // since this shipped.
  await db.schema
    .alterTable("types")
    .addColumn("restored_on", "date")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("types").dropColumn("restored_on").execute();
  await db.schema.dropTable("worker_type_counting_since").execute();
  await db.schema.dropTable("policy_type_counting_since").execute();
}
