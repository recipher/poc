import { sql, type Kysely } from "kysely";

/** Whole and half days, none below nothing. */
const halves = (column: string) =>
  sql.raw(`${column} * 2 = trunc(${column} * 2)`);

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Carry-over's deficit, which its `days` (`minutes` in hours) hold
  // below nothing, in its own column, as a deficit fills no Tier part
  // (ADR 0088): nothing, or all that was left when a deficit carries, in
  // its unit's column. Expand only (ADR 0012): this server writes it
  // beside `days` and reads it; a later deploy stops writing `days`.
  await sql`
    alter table carry_overs
      add column deficit numeric(5, 1)
        check (deficit <= 0 and ${halves("deficit")}),
      add column deficit_minutes integer check (deficit_minutes <= 0)
  `.execute(db);
  await sql`
    update carry_overs set
      deficit = case when unit = 'hours' then null
        else least(coalesce(days, 0), 0) end,
      deficit_minutes = case when unit = 'hours'
        then least(coalesce(minutes, 0), 0) end
  `.execute(db);
  // The server a deploy behind writes the days carried and its deficit
  // in `days` (`minutes`) alone: its deficit follows them, whenever it
  // writes them. This server writes both, the same; a server that writes
  // the deficit alone leaves `days` as it was, and following it changes
  // nothing.
  await sql`
    create function carry_overs_deficit_followed() returns trigger
    language plpgsql as $$
    begin
      if (tg_op = 'INSERT' and new.deficit is null
            and new.deficit_minutes is null)
          or (tg_op = 'UPDATE' and (new.days is distinct from old.days
            or new.minutes is distinct from old.minutes)) then
        if new.unit = 'hours' then
          new.deficit := null;
          new.deficit_minutes := least(coalesce(new.minutes, 0), 0);
        else
          new.deficit := least(coalesce(new.days, 0), 0);
          new.deficit_minutes := null;
        end if;
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger carry_overs_deficit_followed
    before insert or update on carry_overs
    for each row execute function carry_overs_deficit_followed()
  `.execute(db);
  await sql`
    alter table carry_overs
      add constraint carry_overs_deficit_carries_check
        check (case when unit = 'hours'
          then deficit is null and deficit_minutes is not null
            and (deficit_minutes = 0
              or (deficit_carries and deficit_minutes = left_over_minutes))
          else deficit_minutes is null and deficit is not null
            and (deficit = 0 or (deficit_carries and deficit = left_over)) end)
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger carry_overs_deficit_followed on carry_overs`.execute(
    db,
  );
  await sql`drop function carry_overs_deficit_followed()`.execute(db);
  await sql`
    alter table carry_overs
      drop constraint carry_overs_deficit_carries_check,
      drop column deficit,
      drop column deficit_minutes
  `.execute(db);
}
