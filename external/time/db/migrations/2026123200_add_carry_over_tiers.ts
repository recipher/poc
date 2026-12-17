import { sql, type Kysely } from "kysely";

/** Whole and half days, none below nothing. */
const halves = (column: string) =>
  sql.raw(`${column} >= 0 and ${column} * 2 = trunc(${column} * 2)`);

/**
 * The last day days carried into the year starting on `anchor` may be
 * used, `months` on, as the App's `expiryDateOf` has it: the anchor plus
 * the months, clamped to a shorter month's last day, less a day.
 */
const useBy = (anchor: string, months: string) =>
  sql.raw(`case when ${months} is null then null
    else (${anchor} + make_interval(months => ${months}))::date - 1 end`);

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type's carry-over rule as its Tiers (ADR 0088): one or two, each a
  // cap and an expiry, for a Type that counts per Leave year. Tier 1 is
  // the rule's only one so far. A cap in whole and half days from 0.5, or
  // in whole minutes, in whichever its `policy_types` row holds its
  // amounts, null for none; the months its days last, 1 to 60, null for
  // good, only with a cap. Deleted with its `policy_types` row, by
  // cascade. Expand (ADR 0012): the old `carry_over_cap`,
  // `carry_over_cap_minutes` and `carry_over_expiry_months` stay, written
  // as Tier 1, until a later deploy drops them.
  await db.schema
    .createTable("policy_type_tiers")
    .addColumn("policy_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull())
    .addColumn("tier", "smallint", (col) =>
      col.notNull().check(sql`tier in (1, 2)`),
    )
    .addColumn("cap", sql`numeric(4, 1)`, (col) =>
      col.check(sql`cap >= 0.5 and cap * 2 = trunc(cap * 2)`),
    )
    .addColumn("cap_minutes", "integer", (col) =>
      col.check(sql`cap_minutes >= 1`),
    )
    .addColumn("expiry_months", "smallint", (col) =>
      col.check(sql`expiry_months between 1 and 60`),
    )
    .addPrimaryKeyConstraint("policy_type_tiers_pkey", [
      "policy_id",
      "type_id",
      "tier",
    ])
    .addForeignKeyConstraint(
      "policy_type_tiers_policy_type_fkey",
      ["policy_id", "type_id"],
      "policy_types",
      ["policy_id", "type_id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addCheckConstraint(
      "policy_type_tiers_check",
      sql`(cap is null or cap_minutes is null)
        and (expiry_months is null or cap is not null or cap_minutes is not null)`,
    )
    .execute();
  // A Type's Tiers are replaced whole, deleting the old ones, as its
  // protecting Types are. Only where the role is there, as there.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on policy_type_tiers to time_app;
      end if;
    end $$
  `.execute(db);

  // The server a deploy behind writes the rule in the old columns alone:
  // Tier 1 follows them, and a row that no longer counts has no Tiers.
  // This server writes both, the old columns as Tier 1, so following them
  // changes nothing of its Tiers.
  await sql`
    create function policy_type_tiers_followed() returns trigger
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
    $$
  `.execute(db);
  await sql`
    create trigger policy_type_tiers_followed after insert or update
    on policy_types
    for each row execute function policy_type_tiers_followed()
  `.execute(db);
  await sql`
    insert into policy_type_tiers
      (policy_id, type_id, tier, cap, cap_minutes, expiry_months)
    select policy_id, type_id, 1, carry_over_cap, carry_over_cap_minutes,
      carry_over_expiry_months
    from policy_types
    where counts and not withdrawn and window_opens_weeks is null
  `.execute(db);

  // A Carry-over's ordinary days as a part per Tier of its rule (ADR
  // 0088), beside its Protected days' parts: the Tier's cap as the rule
  // stored it whole, and as pro-rated for the Worker's year (null where
  // it wasn't worked out, as for a part the server a deploy behind
  // wrote), and its expiry, 1 to 60 months, null for good; the
  // last day its days may be used; the days it kept, never below nothing,
  // since a deficit fills no part; and whether the Worker was reminded
  // they're about to lapse. In the Carry-over's unit: whole and half days,
  // or whole minutes in hours. Deleted with its Carry-over, by cascade,
  // which only the owner ever deletes. Expand (ADR 0012): the Carry-over's
  // `cap`, `expiry_months`, `days` and `reminded_at` stay, written as
  // before.
  await sql`
    create table carry_over_tier_parts (
      carry_over_id text not null references carry_overs (id) on delete cascade,
      tier smallint not null check (tier in (1, 2)),
      cap numeric(4, 1) check (cap >= 0.5 and cap * 2 = trunc(cap * 2)),
      cap_minutes integer check (cap_minutes >= 1),
      pro_rated_cap numeric(4, 1) check (${halves("pro_rated_cap")}
        and pro_rated_cap <= cap),
      pro_rated_cap_minutes integer check (pro_rated_cap_minutes >= 0
        and pro_rated_cap_minutes <= cap_minutes),
      expiry_months smallint check (expiry_months between 1 and 60),
      use_by date,
      unit text not null default 'days' check (unit in ('days', 'hours')),
      days numeric(5, 1) check (${halves("days")}),
      minutes integer check (minutes >= 0),
      reminded_at timestamptz,
      constraint carry_over_tier_parts_pkey primary key (carry_over_id, tier),
      constraint carry_over_tier_parts_expiry_check
        check ((expiry_months is null) = (use_by is null)
          and (expiry_months is null or cap is not null
            or cap_minutes is not null)),
      constraint carry_over_tier_parts_unit_amounts_check
        check (case when unit = 'hours'
          then cap is null and pro_rated_cap is null and days is null
            and minutes is not null
          else cap_minutes is null and pro_rated_cap_minutes is null
            and minutes is null and days is not null end),
      constraint carry_over_tier_parts_within_cap_check
        check (case when unit = 'hours'
          then minutes <= coalesce(pro_rated_cap_minutes, cap_minutes, 0)
          else days <= coalesce(pro_rated_cap, cap, 0) end)
    )
  `.execute(db);

  // The carry sum covers the Tier parts: together they hold the days the
  // Carry-over carried, none for a deficit. Checked when the transaction
  // commits, so a Carry-over and its parts are written in either order.
  await sql`
    create function carry_over_tier_parts_carry_sum() returns trigger
    language plpgsql as $$
    declare
      carried record;
    begin
      select coalesce(sum(part.days), 0) as days,
          coalesce(sum(part.minutes), 0) as minutes,
          greatest(coalesce(carry_overs.days, 0), 0) as carried_days,
          greatest(coalesce(carry_overs.minutes, 0), 0) as carried_minutes,
          count(part.tier) as parts
        into carried
        from carry_overs
        left join carry_over_tier_parts part
          on part.carry_over_id = carry_overs.id
        where carry_overs.id = new.carry_over_id
        group by carry_overs.id;
      if carried.parts > 0 and (carried.days <> carried.carried_days
          or carried.minutes <> carried.carried_minutes) then
        raise exception 'new row for relation "carry_over_tier_parts" violates check constraint "carry_over_tier_parts_carry_sum_check"'
          using errcode = 'check_violation';
      end if;
      return null;
    end
    $$
  `.execute(db);
  await sql`
    create constraint trigger carry_over_tier_parts_carry_sum
    after insert or update on carry_over_tier_parts
    deferrable initially deferred
    for each row execute function carry_over_tier_parts_carry_sum()
  `.execute(db);

  // The server a deploy behind writes a Carry-over's days and reminded
  // mark in its own columns alone: a Carry-over with one Tier keeps its
  // part in step with them. This server writes both, so following them
  // changes nothing of its parts.
  await sql`
    create function carry_over_tier_parts_followed() returns trigger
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
    $$
  `.execute(db);
  await sql`
    create trigger carry_over_tier_parts_followed after insert or update
    on carry_overs
    for each row execute function carry_over_tier_parts_followed()
  `.execute(db);
  await sql`
    insert into carry_over_tier_parts (carry_over_id, tier, cap, cap_minutes,
      expiry_months, use_by, unit, days, minutes, reminded_at)
    select id, 1, cap, cap_minutes, expiry_months,
      ${useBy("anchor", "expiry_months")}, unit,
      case when unit = 'hours' then null else greatest(days, 0) end,
      case when unit = 'hours' then greatest(minutes, 0) end,
      reminded_at
    from carry_overs
  `.execute(db);
  // Checked now, not at commit: the migrator runs every pending migration
  // in one transaction, and Postgres refuses to alter a table with
  // checks still pending, as the next migration does.
  await sql`set constraints carry_over_tier_parts_carry_sum immediate`.execute(
    db,
  );
  await sql`set constraints carry_over_tier_parts_carry_sum deferred`.execute(
    db,
  );

  // Whether a Carry-over's caps were pro-rated for the part of its year
  // the Worker was employed, as well as by their Working patterns: false
  // for every one made before, fixed again by its patterns alone.
  await db.schema
    .alterTable("carry_overs")
    .addColumn("caps_pro_rated_part_year", "boolean", (col) =>
      col.notNull().defaultTo(false),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("carry_overs")
    .dropColumn("caps_pro_rated_part_year")
    .execute();
  await sql`drop trigger carry_over_tier_parts_followed on carry_overs`.execute(
    db,
  );
  await sql`drop function carry_over_tier_parts_followed()`.execute(db);
  await db.schema.dropTable("carry_over_tier_parts").execute();
  await sql`drop function carry_over_tier_parts_carry_sum()`.execute(db);
  await sql`drop trigger policy_type_tiers_followed on policy_types`.execute(
    db,
  );
  await sql`drop function policy_type_tiers_followed()`.execute(db);
  await db.schema.dropTable("policy_type_tiers").execute();
}
