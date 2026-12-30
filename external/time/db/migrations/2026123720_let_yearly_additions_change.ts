import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Yearly addition may be changed, or stopped from counting in any Leave
  // year that hasn't ended (ADR 0124). `amount_set_at` is when its amount was
  // last set, whose average Working day it converts by if its Type's unit
  // changes. Expand only (ADR 0012): the server a deploy behind neither reads
  // nor writes these, and the defaults say what it means.
  await db.schema
    .alterTable("yearly_additions")
    .addColumn("stopped", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("amount_set_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();
  await sql`update yearly_additions set amount_set_at = created_at`.execute(db);

  // What one was before each change, for the Leave years that had ended by
  // then, on `changed_on`: one with no Carry-over is still worked out on every
  // read. In the addition's own unit, which never changes.
  await db.schema
    .createTable("yearly_additions_before")
    .addColumn("yearly_addition_id", "text", (col) =>
      col.notNull().references("yearly_additions.id"),
    )
    .addColumn("version", "integer", (col) => col.notNull())
    .addColumn("changed_on", "date", (col) => col.notNull())
    .addColumn("days", sql`numeric(4, 1)`, (col) =>
      col.check(sql`days > 0 and days * 2 = trunc(days * 2)`),
    )
    .addColumn("minutes", "integer", (col) => col.check(sql`minutes > 0`))
    .addColumn("amount_set_at", "timestamptz", (col) => col.notNull())
    .addColumn("first_year_start", "date", (col) => col.notNull())
    .addColumn("last_year_start", "date")
    .addColumn("stopped", "boolean", (col) => col.notNull())
    .addColumn("reason", "text", (col) => col.notNull())
    .addPrimaryKeyConstraint("yearly_additions_before_pkey", [
      "yearly_addition_id",
      "version",
    ])
    .addCheckConstraint(
      "yearly_additions_before_amount_check",
      sql`(days is null) <> (minutes is null)`,
    )
    .addCheckConstraint(
      "yearly_additions_before_end_check",
      sql`(last_year_start >= first_year_start) is not false`,
    )
    .execute();
  // Only its Leave years move, with a corrected Start date, as an Adjustment's.
  await sql`
    create function yearly_additions_before_kept() returns trigger language plpgsql as $$
    begin
      if to_jsonb(new) - 'first_year_start' - 'last_year_start'
        is distinct from to_jsonb(old) - 'first_year_start' - 'last_year_start' then
        raise exception 'what a Yearly addition was before a change never changes but for its Leave years'
          using errcode = 'restrict_violation';
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger yearly_additions_before_kept before update on yearly_additions_before
    for each row execute function yearly_additions_before_kept()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("yearly_additions_before").execute();
  await sql`drop function yearly_additions_before_kept()`.execute(db);
  await db.schema
    .alterTable("yearly_additions")
    .dropColumn("stopped")
    .dropColumn("amount_set_at")
    .execute();
}
