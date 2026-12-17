import { sql, type Kysely } from "kysely";

/**
 * The first day of the Leave year a newly stored part's days were left in,
 * from `part`'s Carry-over: its own year's for a newly Protected part; for
 * one passing through, the year of the newly Protected part it began as,
 * the latest before it with its protecting Type and use-by date, else its
 * own year's.
 */
const carriedFromOf = (part: string) =>
  sql.raw(`(
  select coalesce(
    case when not ${part}.passing then null else (
      select origin.year_first_day
      from carry_over_protected_days earlier
      join carry_overs origin on origin.id = earlier.carry_over_id
      where origin.worker_id = carry_over.worker_id
        and origin.type_id = carry_over.type_id
        and origin.anchor < carry_over.anchor
        and not earlier.passing
        and earlier.protector_type_id = ${part}.protector_type_id
        and earlier.use_by is not distinct from ${part}.use_by
      order by origin.anchor desc
      limit 1
    ) end,
    carry_over.year_first_day)
  from carry_overs carry_over
  where carry_over.id = ${part}.carry_over_id
)`);

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Tier's days that outlast the next Leave year pass into its
  // Carry-over with their date (ADR 0088), as Protected days do: a part
  // passing through with no protecting Type. Each part now says the Leave
  // year its days were left in (`carried_from`, its first day), so that a
  // Worker holding days from several years sees which is which. Expand
  // only (ADR 0012): the server a deploy behind reads parts joined to
  // their protecting Type, so never sees these, and writes parts without
  // `carried_from`, which the trigger fills as the backfill does, so it's
  // never null, though it may be written so.
  await sql`alter table carry_over_protected_days
    alter column protector_type_id drop not null,
    add column carried_from date,
    add constraint carry_over_protected_days_protector_check
      check (protector_type_id is not null or passing)`.execute(db);
  await sql`update carry_over_protected_days part
    set carried_from = ${carriedFromOf("part")}`.execute(db);
  await sql`
    create function carry_over_protected_days_carried_from() returns trigger
    language plpgsql as $$
    begin
      if new.carried_from is null then
        new.carried_from := ${carriedFromOf("new")};
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger carry_over_protected_days_carried_from before insert
    on carry_over_protected_days
    for each row execute function carry_over_protected_days_carried_from()
  `.execute(db);

  // One part for each protecting Type, and each passing through by its
  // use-by date and the year it came from.
  await sql`drop index carry_over_protected_days_part_key`.execute(db);
  await sql`create unique index carry_over_protected_days_part_key on carry_over_protected_days (carry_over_id, coalesce(protector_type_id, ''), passing, coalesce(use_by, 'infinity'::date), carried_from)`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`delete from carry_over_protected_days
    where protector_type_id is null`.execute(db);
  await sql`drop index carry_over_protected_days_part_key`.execute(db);
  await sql`create unique index carry_over_protected_days_part_key on carry_over_protected_days (carry_over_id, protector_type_id, passing, coalesce(use_by, 'infinity'::date))`.execute(
    db,
  );
  await sql`drop trigger carry_over_protected_days_carried_from
    on carry_over_protected_days`.execute(db);
  await sql`drop function carry_over_protected_days_carried_from()`.execute(db);
  await sql`alter table carry_over_protected_days
    drop constraint carry_over_protected_days_protector_check,
    drop column carried_from,
    alter column protector_type_id set not null`.execute(db);
}
