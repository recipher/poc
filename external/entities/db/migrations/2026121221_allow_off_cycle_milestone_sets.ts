import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a Milestone set with no Pay frequency is an
  // Off-cycle milestone set, for Off-cycles only. The server a deploy
  // behind never writes one, and never reads one but in the list, so it
  // runs safely over the pool. The frequency check passes a null.
  await db.schema
    .alterTable("milestone_sets")
    .alterColumn("frequency", (col) => col.dropNotNull())
    .execute();

  // The pool keeps the rules each Pay frequency has: a name is unique
  // within it and its kind, ignoring case, Archived sets included, and it
  // has one default of each kind. `nulls not distinct` (Postgres 15+)
  // makes the nulls one pool.
  await sql`drop index milestone_sets_name_key`.execute(db);
  await sql`create unique index milestone_sets_name_key on milestone_sets (frequency, kind, lower(name)) nulls not distinct`.execute(
    db,
  );
  await sql`drop index milestone_sets_default_key`.execute(db);
  await sql`create unique index milestone_sets_default_key on milestone_sets (frequency, kind) nulls not distinct where is_default`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop index milestone_sets_default_key`.execute(db);
  await sql`create unique index milestone_sets_default_key on milestone_sets (frequency, kind) where is_default`.execute(
    db,
  );
  await sql`drop index milestone_sets_name_key`.execute(db);
  await sql`create unique index milestone_sets_name_key on milestone_sets (frequency, kind, lower(name))`.execute(
    db,
  );
  await db.schema
    .alterTable("milestone_sets")
    .alterColumn("frequency", (col) => col.setNotNull())
    .execute();
}
