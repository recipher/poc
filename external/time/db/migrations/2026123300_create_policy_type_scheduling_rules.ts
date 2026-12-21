import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type's Scheduling rules in a Policy (ADR 0099), part of its counting
  // per Leave year, beside its Tiers and protecting Types: each in its
  // place in the list, from 0, its kind, and its length, whole and half
  // days or whole weeks, at most a year. So far the Limits on a Block, at
  // most one of each kind; each later kind is one more. Read only for a
  // Type that counts per Leave year. Deleted with its `policy_types` row,
  // by cascade, so the server a deploy behind, which knows nothing of
  // them, can still hand the Type back. Expand only (ADR 0012): a new
  // table the old server never reads.
  await db.schema
    .createTable("policy_type_scheduling_rules")
    .addColumn("policy_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull())
    .addColumn("position", "smallint", (col) =>
      col.notNull().check(sql`position >= 0`),
    )
    .addColumn("kind", "text", (col) =>
      col.notNull().check(sql`kind in ('mostInOneBlock', 'shortestBlock')`),
    )
    .addColumn("length", sql`numeric(4, 1)`, (col) => col.notNull())
    .addColumn("length_unit", "text", (col) =>
      col.notNull().check(sql`length_unit in ('days', 'weeks')`),
    )
    .addPrimaryKeyConstraint("policy_type_scheduling_rules_pkey", [
      "policy_id",
      "type_id",
      "position",
    ])
    .addForeignKeyConstraint(
      "policy_type_scheduling_rules_policy_type_fkey",
      ["policy_id", "type_id"],
      "policy_types",
      ["policy_id", "type_id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addCheckConstraint(
      "policy_type_scheduling_rules_length_check",
      sql`length > 0 and case length_unit
        when 'weeks' then length = trunc(length) and length <= 52
        else length * 2 = trunc(length * 2) and length <= 366 end`,
    )
    .execute();
  // One Limit on a Block of each kind for a Type in a Policy.
  await sql`
    create unique index policy_type_scheduling_rules_limit_key
    on policy_type_scheduling_rules (policy_id, type_id, kind)
    where kind in ('mostInOneBlock', 'shortestBlock')
  `.execute(db);

  // A Type's rules are replaced whole, deleting the old ones, as its
  // Tiers and protecting Types are. Only where the role is there, as there.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on policy_type_scheduling_rules to time_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("policy_type_scheduling_rules").execute();
}
