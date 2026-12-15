import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Types that protect a Type's unused days when its Leave year ends
  // (ADR 0085), part of its carry-over rule in a Policy: each protecting
  // Type, never the Type itself, and how many months from the anchor its
  // Protected days last, 1 to 60, null for good. Read only for a Type that
  // counts per Leave year. Deleted with its `policy_types` row, by cascade,
  // so the server a deploy behind, which knows nothing of it, can still
  // hand the Type back. Expand only (ADR 0012): a new table the old server
  // never reads.
  await db.schema
    .createTable("policy_type_protectors")
    .addColumn("policy_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull())
    .addColumn("protector_type_id", "text", (col) =>
      col.notNull().references("types.id"),
    )
    .addColumn("expiry_months", "smallint", (col) =>
      col.check(sql`expiry_months between 1 and 60`),
    )
    .addPrimaryKeyConstraint("policy_type_protectors_pkey", [
      "policy_id",
      "type_id",
      "protector_type_id",
    ])
    .addForeignKeyConstraint(
      "policy_type_protectors_policy_type_fkey",
      ["policy_id", "type_id"],
      "policy_types",
      ["policy_id", "type_id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addCheckConstraint(
      "policy_type_protectors_check",
      sql`protector_type_id <> type_id`,
    )
    .execute();
  await sql`create index policy_type_protectors_protector_type_id_idx on policy_type_protectors (protector_type_id)`.execute(
    db,
  );

  // A Type's protecting Types are replaced whole, deleting the old ones: an
  // exception to `time_app` deleting nothing, as `policy_types` is. Only
  // where the role is there, as there.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on policy_type_protectors to time_app;
      end if;
    end $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("policy_type_protectors").execute();
}
