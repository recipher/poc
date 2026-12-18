import { sql, type Kysely } from "kysely";

/** The last day days carried into the year starting on `anchor` may be used. */
const useBy = (anchor: string, months: string) =>
  sql.raw(`case when ${months} is null then null
    else (${anchor} + make_interval(months => ${months}))::date - 1 end`);

/** Its amounts in hours, as the server a deploy behind checked them. */
const amountsInHours = (withCarryOver: boolean) =>
  sql.raw(`allowance is null ${withCarryOver ? "and carry_over_cap is null" : ""}
  and arrival_allowance is null and arrival_allowance_several is null
  and (arrival_allowance_minutes is not null
    or arrival_allowance_several_minutes is null)`);

/** Its amounts in days or weeks: no minutes columns. */
const amountsInDays = (withCarryOver: boolean) =>
  sql.raw(`allowance_minutes is null
  ${withCarryOver ? "and carry_over_cap_minutes is null" : ""}
  and arrival_allowance_minutes is null
  and arrival_allowance_several_minutes is null`);

/** A `policy_types` row's amounts in its unit's columns. */
const policyTypesUnitAmounts = (withCarryOver: boolean) => sql`
  (unit is distinct from 'weeks' or window_opens_weeks is not null)
  and case
    when unit = 'hours' then ${amountsInHours(withCarryOver)}
    when unit is null then (${amountsInHours(withCarryOver)})
      or (${amountsInDays(withCarryOver)})
    else ${amountsInDays(withCarryOver)}
  end`;

/** A Carry-over's amounts in its unit's columns. */
const carryOversUnitAmounts = (withOldColumns: boolean) =>
  sql.raw(`case when unit = 'hours'
    then allowance is null and left_over is null and protected_days is null
      and allowance_minutes is not null and left_over_minutes is not null
      and protected_minutes is not null
      ${withOldColumns ? "and cap is null and days is null and minutes is not null" : ""}
    else allowance_minutes is null and left_over_minutes is null
      and protected_minutes is null
      and allowance is not null and left_over is not null
      and protected_days is not null
      ${withOldColumns ? "and cap_minutes is null and minutes is null and days is not null" : ""}
    end`);

/** The carry sum, as the server a deploy behind checked it. */
const carrySum = sql`case
  when left_over < 0 then case when deficit_carries then left_over else 0 end
  when cap is null then 0
  else least(left_over, cap)
end`;

/** The carry sum of what's left once the Protected days are filled. */
const carrySumAfterProtected = sql`case
  when left_over < 0 then case when deficit_carries then left_over else 0 end
  when cap is null then 0
  else least(left_over - protected_days, cap)
end`;

/** The carry sum in minutes, of a Carry-over in hours. */
const carrySumMinutes = sql`case
  when left_over_minutes < 0
    then case when deficit_carries then left_over_minutes else 0 end
  when cap_minutes is null then 0
  else least(left_over_minutes - protected_minutes, cap_minutes)
end`;

/**
 * The carry sum check of a Carry-over's Tier parts: a Carry-over with a
 * second Tier's part holds no more than was left in every part and its
 * Protected days together, the rest lapsed; and, `againstOldColumns`, its
 * first Tier's part holds the days its own `days` (or `minutes`) column
 * does, as migration 2026123205 left it.
 */
const tierPartsCarrySum = (againstOldColumns: boolean) => sql`
  create or replace function carry_over_tier_parts_carry_sum() returns trigger
  language plpgsql as $$
  declare
    carried record;
  begin
    select coalesce(sum(part.days), 0) as days,
        coalesce(sum(part.minutes), 0) as minutes,
        greatest(coalesce(carry_overs.days, 0), 0) as carried_days,
        greatest(coalesce(carry_overs.minutes, 0), 0) as carried_minutes,
        count(part.tier) as parts,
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
    if carried.parts > 0 and ((${sql.raw(String(againstOldColumns))}
          and (carried.days <> carried.carried_days
            or carried.minutes <> carried.carried_minutes))
        or (carried.has_second and carried.over_left)) then
      raise exception 'new row for relation "carry_over_tier_parts" violates check constraint "carry_over_tier_parts_carry_sum_check"'
        using errcode = 'check_violation';
    end if;
    return null;
  end
  $$`;

/** The cap the old columns held for a Tier with no limit. */
const noLimitDays = "999.5";
const noLimitMinutes = "2147483647";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The first step of the contract of Carry-over Tiers (ADR 0088, ADR
  // 0012): this server reads and writes a Type's rule in its Tiers alone,
  // and a Carry-over's days carried in its Tier parts alone, no longer the
  // old cap and expiry columns of `policy_types`, nor the `cap`,
  // `cap_minutes`, `expiry_months`, `days`, `minutes` and `reminded_at`
  // of `carry_overs`. Nothing is dropped: the server a deploy behind
  // still writes them beside the Tiers, as it always has, and a later
  // deploy drops them.

  // The old columns no longer hold the rule or the days carried: this
  // server leaves them empty in a row it adds and as they were in one it
  // changes, so nothing checks them against the rest. Its deficit is in
  // `deficit` (`deficit_minutes`), which migration 2026123207 checks and
  // fills from the days a server that writes them alone writes; this one
  // leaves `days` as it was, so following it changes nothing.
  await sql`
    alter table carry_overs
      drop constraint carry_overs_carry_sum_check,
      drop constraint carry_overs_carry_sum_minutes_check,
      drop constraint carry_overs_unit_amounts_check,
      add constraint carry_overs_unit_amounts_check
        check (${carryOversUnitAmounts(false)})
  `.execute(db);

  // A Carry-over's Tier parts no longer follow its old columns, which the
  // server a deploy behind writes beside the parts it writes itself, nor
  // are they checked against them: only, with a second Tier's part,
  // against what was left.
  await tierPartsCarrySum(false).execute(db);
  await sql`drop trigger carry_over_tier_parts_followed
    on carry_overs`.execute(db);
  await sql`drop function carry_over_tier_parts_followed()`.execute(db);

  // A Type's old carry-over columns, likewise: only its deficit setting
  // stays, and only a Type that counts carries a deficit. Tier 1 still
  // follows them as the server a deploy behind writes them; this server
  // writes its Tiers whole after them.
  await sql`
    alter table policy_types
      drop constraint policy_types_carry_over_check,
      add constraint policy_types_carry_over_check
        check (counts or not carry_over_deficit),
      drop constraint policy_types_unit_amounts_check,
      add constraint policy_types_unit_amounts_check
        check (${policyTypesUnitAmounts(false)})
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // The old columns as the Tiers hold them, as this server no longer
  // wrote them: Tier 1, no limit as the most each cap column holds.
  await sql`
    update policy_types set
      carry_over_cap = case when tier.no_limit and policy_types.unit is distinct from 'hours'
          and policy_types.allowance_minutes is null
        then ${sql.raw(noLimitDays)} else tier.cap end,
      carry_over_cap_minutes = case when tier.no_limit
          and (policy_types.unit = 'hours'
            or policy_types.allowance_minutes is not null)
        then ${sql.raw(noLimitMinutes)} else tier.cap_minutes end,
      carry_over_expiry_months = tier.expiry_months
    from policy_type_tiers tier
    where tier.policy_id = policy_types.policy_id
      and tier.type_id = policy_types.type_id and tier.tier = 1
  `.execute(db);
  await sql`
    update policy_types set carry_over_cap = null,
      carry_over_cap_minutes = null, carry_over_expiry_months = null
    where not exists (select from policy_type_tiers tier
      where tier.policy_id = policy_types.policy_id
        and tier.type_id = policy_types.type_id)
  `.execute(db);
  await sql`
    alter table policy_types
      drop constraint policy_types_unit_amounts_check,
      add constraint policy_types_unit_amounts_check
        check (${policyTypesUnitAmounts(true)}),
      drop constraint policy_types_carry_over_check,
      add constraint policy_types_carry_over_check
        check ((counts or (carry_over_cap is null
            and carry_over_cap_minutes is null
            and carry_over_expiry_months is null and not carry_over_deficit))
          and (carry_over_expiry_months is null or carry_over_cap is not null
            or carry_over_cap_minutes is not null))
  `.execute(db);

  await sql`
    update carry_overs set
      cap = case when carry_overs.unit = 'hours' then null
        when tier.no_limit then ${sql.raw(noLimitDays)} else tier.cap end,
      cap_minutes = case when carry_overs.unit <> 'hours' then null
        when tier.no_limit then ${sql.raw(noLimitMinutes)}
        else tier.cap_minutes end,
      expiry_months = tier.expiry_months,
      days = case when carry_overs.unit = 'hours' then null
        when carry_overs.deficit < 0 then carry_overs.deficit
        else tier.days end,
      minutes = case when carry_overs.unit <> 'hours' then null
        when carry_overs.deficit_minutes < 0 then carry_overs.deficit_minutes
        else tier.minutes end,
      reminded_at = tier.reminded_at
    from carry_over_tier_parts tier
    where tier.carry_over_id = carry_overs.id and tier.tier = 1
  `.execute(db);
  await sql`
    alter table carry_overs
      drop constraint carry_overs_unit_amounts_check,
      add constraint carry_overs_unit_amounts_check
        check (${carryOversUnitAmounts(true)}),
      add constraint carry_overs_carry_sum_check
        check (days = 0 or days = ${carrySum}
          or days = ${carrySumAfterProtected}
          or (left_over > 0 and cap is not null and days > 0
            and days <= least(left_over - protected_days, cap))),
      add constraint carry_overs_carry_sum_minutes_check
        check (minutes = 0 or minutes = ${carrySumMinutes}
          or (left_over_minutes > 0 and cap_minutes is not null and minutes > 0
            and minutes <= least(left_over_minutes - protected_minutes,
              cap_minutes)))
  `.execute(db);

  await sql`
    create function carry_over_tier_parts_followed() returns trigger
    language plpgsql as $$
    declare
      no_limit boolean := coalesce(new.cap = ${sql.raw(noLimitDays)}, false)
        or coalesce(new.cap_minutes = ${sql.raw(noLimitMinutes)}, false);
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
    $$
  `.execute(db);
  await sql`
    create trigger carry_over_tier_parts_followed after insert or update
    on carry_overs
    for each row execute function carry_over_tier_parts_followed()
  `.execute(db);
  await tierPartsCarrySum(true).execute(db);
}
