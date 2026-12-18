import { sql, type Kysely } from "kysely";

/**
 * The cap the old columns hold for a Tier with no limit: the most
 * `numeric(4, 1)` holds in half days, and the most an `integer` holds in
 * minutes. The server a deploy behind carries everything left up to it,
 * which is everything.
 */
const noLimitDays = "999.5";
const noLimitMinutes = "2147483647";

/** Whether the old cap columns `days` and `minutes` hold no limit. */
const noLimitIn = (days: string, minutes: string) =>
  sql.raw(`coalesce(${days} = ${noLimitDays}, false)
    or coalesce(${minutes} = ${noLimitMinutes}, false)`);

/** The last day days carried into the year starting on `anchor` may be used. */
const useBy = (anchor: string, months: string) =>
  sql.raw(`case when ${months} is null then null
    else (${anchor} + make_interval(months => ${months}))::date - 1 end`);

/**
 * The trigger keeping Tier 1 of a Type's rule in step with the old columns
 * the server a deploy behind writes, `withNoLimit` reading their no-limit
 * cap as no limit.
 */
const policyTypeTiersFollowed = (withNoLimit: boolean) => {
  const noLimit = noLimitIn("new.carry_over_cap", "new.carry_over_cap_minutes");
  return withNoLimit
    ? sql`
    create or replace function policy_type_tiers_followed() returns trigger
    language plpgsql as $$
    declare
      no_limit boolean := ${noLimit};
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
    $$`
    : sql`
    create or replace function policy_type_tiers_followed() returns trigger
    language plpgsql as $$
    begin
      if new.counts and not new.withdrawn
        and new.window_opens_weeks is null then
        insert into policy_type_tiers
          (policy_id, type_id, tier, cap, cap_minutes, expiry_months)
        values (new.policy_id, new.type_id, 1, new.carry_over_cap,
          new.carry_over_cap_minutes, new.carry_over_expiry_months)
        on conflict (policy_id, type_id, tier) do update set
          cap = excluded.cap,
          cap_minutes = excluded.cap_minutes,
          expiry_months = excluded.expiry_months;
      else
        delete from policy_type_tiers
        where policy_id = new.policy_id and type_id = new.type_id;
      end if;
      return null;
    end
    $$`;
};

/**
 * The trigger keeping a Carry-over's one Tier part in step with its old
 * columns, `withNoLimit` reading their no-limit cap as no limit.
 */
const carryOverTierPartsFollowed = (withNoLimit: boolean) => {
  const noLimit = noLimitIn("new.cap", "new.cap_minutes");
  return withNoLimit
    ? sql`
    create or replace function carry_over_tier_parts_followed() returns trigger
    language plpgsql as $$
    declare
      no_limit boolean := ${noLimit};
    begin
      if (select count(*) from carry_over_tier_parts
          where carry_over_id = new.id) <= 1 then
        insert into carry_over_tier_parts (carry_over_id, tier, cap,
          cap_minutes, no_limit, expiry_months, use_by, unit, days, minutes,
          reminded_at)
        values (new.id, 1,
          case when no_limit then null else new.cap end,
          case when no_limit then null else new.cap_minutes end,
          no_limit, new.expiry_months,
          ${useBy("new.anchor", "new.expiry_months")}, new.unit,
          case when new.unit = 'hours' then null else greatest(new.days, 0) end,
          case when new.unit = 'hours' then greatest(new.minutes, 0) end,
          new.reminded_at)
        on conflict (carry_over_id, tier) do update set
          cap = excluded.cap,
          cap_minutes = excluded.cap_minutes,
          no_limit = excluded.no_limit,
          expiry_months = excluded.expiry_months,
          use_by = excluded.use_by,
          unit = excluded.unit,
          days = excluded.days,
          minutes = excluded.minutes,
          reminded_at = excluded.reminded_at,
          -- Its cap as pro-rated holds while its days keep within it:
          -- the server a deploy behind doesn't know it.
          pro_rated_cap = case when excluded.days
            <= carry_over_tier_parts.pro_rated_cap
            then carry_over_tier_parts.pro_rated_cap end,
          pro_rated_cap_minutes = case when excluded.minutes
            <= carry_over_tier_parts.pro_rated_cap_minutes
            then carry_over_tier_parts.pro_rated_cap_minutes end;
      end if;
      return null;
    end
    $$`
    : sql`
    create or replace function carry_over_tier_parts_followed() returns trigger
    language plpgsql as $$
    begin
      if (select count(*) from carry_over_tier_parts
          where carry_over_id = new.id) <= 1 then
        insert into carry_over_tier_parts (carry_over_id, tier, cap,
          cap_minutes, expiry_months, use_by, unit, days, minutes, reminded_at)
        values (new.id, 1, new.cap, new.cap_minutes, new.expiry_months,
          ${useBy("new.anchor", "new.expiry_months")}, new.unit,
          case when new.unit = 'hours' then null else greatest(new.days, 0) end,
          case when new.unit = 'hours' then greatest(new.minutes, 0) end,
          new.reminded_at)
        on conflict (carry_over_id, tier) do update set
          cap = excluded.cap,
          cap_minutes = excluded.cap_minutes,
          expiry_months = excluded.expiry_months,
          use_by = excluded.use_by,
          unit = excluded.unit,
          days = excluded.days,
          minutes = excluded.minutes,
          reminded_at = excluded.reminded_at,
          -- Its cap as pro-rated holds while its days keep within it:
          -- the server a deploy behind doesn't know it.
          pro_rated_cap = case when excluded.days
            <= carry_over_tier_parts.pro_rated_cap
            then carry_over_tier_parts.pro_rated_cap end,
          pro_rated_cap_minutes = case when excluded.minutes
            <= carry_over_tier_parts.pro_rated_cap_minutes
            then carry_over_tier_parts.pro_rated_cap_minutes end;
      end if;
      return null;
    end
    $$`;
};

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Tier may carry with no limit, and last up to 60 months (ADR 0088).
  // Expand (ADR 0012): the old columns hold Tier 1 for the server a deploy
  // behind, its expiries widened to 60 months, which it reads as it
  // always has, and no limit as the most each cap column holds, which
  // carries everything left. The Tiers hold no limit as itself.
  await sql`
    alter table policy_types
      drop constraint policy_types_carry_over_expiry_months_check,
      add constraint policy_types_carry_over_expiry_months_check
        check (carry_over_expiry_months between 1 and 60)
  `.execute(db);
  await sql`
    alter table carry_overs
      drop constraint carry_overs_expiry_months_check,
      add constraint carry_overs_expiry_months_check
        check (expiry_months between 1 and 60)
  `.execute(db);

  await sql`
    alter table policy_type_tiers
      add column no_limit boolean not null default false,
      drop constraint policy_type_tiers_check,
      add constraint policy_type_tiers_check
        check ((cap is null or cap_minutes is null)
          and (not no_limit or (cap is null and cap_minutes is null))
          and (expiry_months is null or no_limit or cap is not null
            or cap_minutes is not null))
  `.execute(db);
  await sql`
    alter table carry_over_tier_parts
      add column no_limit boolean not null default false,
      add constraint carry_over_tier_parts_no_limit_check
        check (not no_limit or (cap is null and cap_minutes is null
          and pro_rated_cap is null and pro_rated_cap_minutes is null)),
      drop constraint carry_over_tier_parts_expiry_check,
      add constraint carry_over_tier_parts_expiry_check
        check ((expiry_months is null) = (use_by is null)
          and (expiry_months is null or no_limit or cap is not null
            or cap_minutes is not null)),
      drop constraint carry_over_tier_parts_within_cap_check,
      add constraint carry_over_tier_parts_within_cap_check
        check (no_limit or case when unit = 'hours'
          then minutes <= coalesce(pro_rated_cap_minutes, cap_minutes, 0)
          else days <= coalesce(pro_rated_cap, cap, 0) end)
  `.execute(db);

  await policyTypeTiersFollowed(true).execute(db);
  await carryOverTierPartsFollowed(true).execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await carryOverTierPartsFollowed(false).execute(db);
  await policyTypeTiersFollowed(false).execute(db);
  await sql`
    alter table carry_over_tier_parts
      drop constraint carry_over_tier_parts_within_cap_check,
      add constraint carry_over_tier_parts_within_cap_check
        check (case when unit = 'hours'
          then minutes <= coalesce(pro_rated_cap_minutes, cap_minutes, 0)
          else days <= coalesce(pro_rated_cap, cap, 0) end),
      drop constraint carry_over_tier_parts_expiry_check,
      add constraint carry_over_tier_parts_expiry_check
        check ((expiry_months is null) = (use_by is null)
          and (expiry_months is null or cap is not null
            or cap_minutes is not null)),
      drop constraint carry_over_tier_parts_no_limit_check,
      drop column no_limit
  `.execute(db);
  await sql`
    alter table policy_type_tiers
      drop constraint policy_type_tiers_check,
      add constraint policy_type_tiers_check
        check ((cap is null or cap_minutes is null)
          and (expiry_months is null or cap is not null
            or cap_minutes is not null)),
      drop column no_limit
  `.execute(db);
  await sql`
    alter table carry_overs
      drop constraint carry_overs_expiry_months_check,
      add constraint carry_overs_expiry_months_check
        check (expiry_months between 1 and 11)
  `.execute(db);
  await sql`
    alter table policy_types
      drop constraint policy_types_carry_over_expiry_months_check,
      add constraint policy_types_carry_over_expiry_months_check
        check (carry_over_expiry_months between 1 and 11)
  `.execute(db);
}
