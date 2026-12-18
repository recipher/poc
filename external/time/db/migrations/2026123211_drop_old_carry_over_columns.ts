import { sql, type Kysely } from "kysely";

/** Whole and half days. */
const halves = (column: string) =>
  sql.raw(`${column} * 2 = trunc(${column} * 2)`);

/** The cap the old columns held for a Tier with no limit. */
const noLimitDays = "999.5";
const noLimitMinutes = "2147483647";

/**
 * The first day of the Leave year a newly stored part's days were left in,
 * from `part`'s Carry-over, as the server before Carry-over Tiers' expand
 * left it to be filled.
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

/**
 * The carry sum check of a Carry-over's Tier parts: one with a second
 * Tier's part holds no more than was left in every part and its Protected
 * days together, the rest lapsed. `withOldColumns`, as migration
 * 2026123210 left it, reading its old `days` and `minutes` beside, which
 * it no longer compared.
 */
const carrySum = (withOldColumns: boolean) => sql`
  create or replace function carry_over_tier_parts_carry_sum() returns trigger
  language plpgsql as $$
  declare
    carried record;
  begin
    select ${sql.raw(
      withOldColumns
        ? `coalesce(sum(part.days), 0) as days,
        coalesce(sum(part.minutes), 0) as minutes,
        greatest(coalesce(carry_overs.days, 0), 0) as carried_days,
        greatest(coalesce(carry_overs.minutes, 0), 0) as carried_minutes,
        count(part.tier) as parts,`
        : "count(part.tier) as parts,",
    )}
        (select coalesce(sum(every_part.days), 0)
          from carry_over_tier_parts every_part
          where every_part.carry_over_id = carry_overs.id)
          + coalesce(carry_overs.protected_days, 0)
          > greatest(coalesce(carry_overs.left_over, 0), 0)
        or (select coalesce(sum(every_part.minutes), 0)
          from carry_over_tier_parts every_part
          where every_part.carry_over_id = carry_overs.id)
          + coalesce(carry_overs.protected_minutes, 0)
          > greatest(coalesce(carry_overs.left_over_minutes, 0), 0)
          as over_left,
        exists (select from carry_over_tier_parts second
          where second.carry_over_id = carry_overs.id and second.tier = 2)
          as has_second
      into carried
      from carry_overs
      left join carry_over_tier_parts part
        on part.carry_over_id = carry_overs.id and part.tier in (1)
      where carry_overs.id = new.carry_over_id
      group by carry_overs.id;
    if carried.parts > 0 and carried.has_second and carried.over_left then
      raise exception 'new row for relation "carry_over_tier_parts" violates check constraint "carry_over_tier_parts_carry_sum_check"'
        using errcode = 'check_violation';
    end if;
    return null;
  end
  $$`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The contract of Carry-over Tiers (ADR 0088, ADR 0012): every server
  // now reads and writes a Type's rule in its Tiers alone, a Carry-over's
  // days carried in its Tier parts and its deficit in its own column, and
  // a part's `carried_from` itself. So the old columns go, with the
  // triggers that kept them and the Tiers in step, the no-limit cap they
  // held, and the trigger that filled a part's year for a server that
  // didn't write it.
  await sql`drop trigger policy_type_tiers_followed on policy_types`.execute(
    db,
  );
  await sql`drop function policy_type_tiers_followed()`.execute(db);
  await sql`drop trigger carry_overs_deficit_followed on carry_overs`.execute(
    db,
  );
  await sql`drop function carry_overs_deficit_followed()`.execute(db);
  await sql`drop trigger carry_over_protected_days_carried_from
    on carry_over_protected_days`.execute(db);
  await sql`drop function carry_over_protected_days_carried_from()`.execute(db);
  // The Tier parts' carry sum no longer reads the old days beside them.
  await carrySum(false).execute(db);

  await sql`
    alter table policy_types
      drop column carry_over_cap,
      drop column carry_over_cap_minutes,
      drop column carry_over_expiry_months
  `.execute(db);
  await sql`
    alter table carry_overs
      drop constraint carry_overs_rule_check,
      drop column cap,
      drop column cap_minutes,
      drop column expiry_months,
      drop column days,
      drop column minutes,
      drop column reminded_at
  `.execute(db);
  await sql`
    alter table carry_over_protected_days
      alter column carried_from set not null
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // The old columns again, empty, as the step before left them for rows
  // it wrote, with their checks.
  await sql`
    alter table carry_over_protected_days
      alter column carried_from drop not null
  `.execute(db);
  await sql`
    alter table carry_overs
      add column cap numeric(4, 1)
        constraint carry_overs_cap_check
          check (cap >= 0.5 and ${halves("cap")}),
      add column expiry_months smallint
        constraint carry_overs_expiry_months_check
          check (expiry_months between 1 and 60),
      add column days numeric(5, 1)
        constraint carry_overs_days_check check (${halves("days")}),
      add column reminded_at timestamptz,
      add column cap_minutes integer
        constraint carry_overs_cap_minutes_check check (cap_minutes >= 1),
      add column minutes integer,
      add constraint carry_overs_rule_check check (expiry_months is null
        or cap is not null or cap_minutes is not null)
  `.execute(db);
  await sql`
    alter table policy_types
      add column carry_over_cap numeric(4, 1)
        constraint policy_types_carry_over_cap_check
          check (carry_over_cap >= 0.5
            and ${halves("carry_over_cap")}),
      add column carry_over_expiry_months smallint
        constraint policy_types_carry_over_expiry_months_check
          check (carry_over_expiry_months between 1 and 60),
      add column carry_over_cap_minutes integer
        constraint policy_types_carry_over_cap_minutes_check
          check (carry_over_cap_minutes >= 1)
  `.execute(db);

  await carrySum(true).execute(db);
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
    create function policy_type_tiers_followed() returns trigger
    language plpgsql as $$
    declare
      no_limit boolean := coalesce(new.carry_over_cap = ${sql.raw(noLimitDays)}, false)
        or coalesce(new.carry_over_cap_minutes = ${sql.raw(noLimitMinutes)}, false);
    begin
      if new.counts and not new.withdrawn
        and new.window_opens_weeks is null then
        insert into policy_type_tiers (policy_id, type_id, tier, cap,
          cap_minutes, no_limit, expiry_months)
        values (new.policy_id, new.type_id, 1,
          case when no_limit then null else new.carry_over_cap end,
          case when no_limit then null else new.carry_over_cap_minutes end,
          no_limit, new.carry_over_expiry_months)
        on conflict (policy_id, type_id, tier) do update set
          cap = excluded.cap,
          cap_minutes = excluded.cap_minutes,
          no_limit = excluded.no_limit,
          expiry_months = excluded.expiry_months;
      else
        delete from policy_type_tiers
        where policy_id = new.policy_id and type_id = new.type_id;
      end if;
      return null;
    end
    $$
  `.execute(db);
  await sql`
    create trigger policy_type_tiers_followed after insert or update
    on policy_types
    for each row execute function policy_type_tiers_followed()
  `.execute(db);
}
