import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type's Steps in a Policy (ADR 0105): each a Length of service, in
  // months, and the whole Allowance from then on, in the Type's unit as
  // `policy_types.allowance` is. That each gives more than the one before
  // is the App's to check. Deleted with their `policy_types` row, by
  // cascade.
  //
  // Expand only (ADR 0012): a new table and a nullable column the server a
  // deploy behind never reads nor writes. So nothing ties either to how
  // the Type counts, which that server may change under them.
  await db.schema
    .alterTable("policy_types")
    .addColumn("steps_count_from", "text", (col) =>
      col.check(sql`steps_count_from in ('reachedIn', 'next')`),
    )
    .execute();

  await db.schema
    .createTable("policy_type_steps")
    .addColumn("policy_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull())
    .addColumn("months", "smallint", (col) =>
      col.notNull().check(sql`months between 1 and 600`),
    )
    .addColumn("allowance", sql`numeric(4, 1)`, (col) =>
      col.check(sql`allowance > 0 and allowance * 2 = trunc(allowance * 2)`),
    )
    .addColumn("allowance_minutes", "integer", (col) =>
      col.check(sql`allowance_minutes > 0`),
    )
    .addPrimaryKeyConstraint("policy_type_steps_pkey", [
      "policy_id",
      "type_id",
      "months",
    ])
    .addForeignKeyConstraint(
      "policy_type_steps_policy_type_fkey",
      ["policy_id", "type_id"],
      "policy_types",
      ["policy_id", "type_id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addCheckConstraint(
      "policy_type_steps_amount_check",
      sql`(allowance is null) <> (allowance_minutes is null)`,
    )
    .execute();
  // Replaced whole, deleting the old ones, as a Type's Scheduling rules
  // are. Only where the role is there, as there.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on policy_type_steps to time_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("policy_type_steps").execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("steps_count_from")
    .execute();
}
