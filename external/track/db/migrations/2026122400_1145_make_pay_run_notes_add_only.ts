import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Note can never be changed or removed, by anyone: the App's role is
  // granted update on every table, so the table refuses it itself. Expand
  // only (ADR 0012): the old server never changes or removes a Note.
  await sql`
    create function refuse_pay_run_note_change() returns trigger
    language plpgsql as $$
    begin
      raise exception 'A Note can never be changed or removed';
    end
    $$`.execute(db);
  await sql`
    create trigger pay_run_notes_add_only
    before update or delete on pay_run_notes
    for each statement execute function refuse_pay_run_note_change()`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger pay_run_notes_add_only on pay_run_notes`.execute(db);
  await sql`drop function refuse_pay_run_note_change()`.execute(db);
}
