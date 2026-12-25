import { sql, type Kysely } from "kysely";

/** Protected days' reference to their Carry-over, removed with it or not. */
const protectedDaysOf = (onDelete: string) =>
  sql`
    alter table carry_over_protected_days
      drop constraint carry_over_protected_days_carry_over_id_fkey,
      add constraint carry_over_protected_days_carry_over_id_fkey
        foreign key (carry_over_id) references carry_overs (id) ${sql.raw(onDelete)}
  `;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A corrected Start date redraws the closed Leave years worked out from
  // it (ADR 0104). One that hasn't ended once redrawn is open again, and
  // its Carry-over goes, with all it holds: its Protected days now by
  // cascade too, as its Tier parts, Steps and extensions already do, so
  // the role needs to delete from `carry_overs` alone.
  await protectedDaysOf("on delete cascade").execute(db);
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on carry_overs to time_app;
      end if;
    end $$
  `.execute(db);

  // An Adjustment made for a Leave year moves with it: its anchor alone may
  // change, and nothing else of it.
  await sql`
    create or replace function adjustments_insert_only() returns trigger language plpgsql as $$
    begin
      if tg_op = 'UPDATE' then
        if to_jsonb(new) - 'leave_year_start' = to_jsonb(old) - 'leave_year_start' then
          return new;
        end if;
      end if;
      raise exception 'an Adjustment is never changed or removed: counter it with another'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    create or replace function adjustments_insert_only() returns trigger language plpgsql as $$
    begin
      raise exception 'an Adjustment is never changed or removed: counter it with another'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        revoke delete on carry_overs from time_app;
      end if;
    end $$
  `.execute(db);
  await protectedDaysOf("").execute(db);
}
