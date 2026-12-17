import { sql, type Kysely } from "kysely";

/** Its amounts in hours: the minutes columns, and no day columns. */
const amountsInHours = sql`allowance is null and carry_over_cap is null
  and arrival_allowance is null and arrival_allowance_several is null
  and (arrival_allowance_minutes is not null
    or arrival_allowance_several_minutes is null)`;

/** Its amounts in days or weeks: no minutes columns. */
const amountsInDays = sql`allowance_minutes is null
  and carry_over_cap_minutes is null and arrival_allowance_minutes is null
  and arrival_allowance_several_minutes is null`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The contract of Time v5's single unit (ADR 0012): every server now
  // writes `unit`, so `arrival_unit` goes, with the triggers that kept the
  // old server's writes coherent. A Type counted per Arrival is the row
  // with a Window; its unit is required, and only it may be in weeks. A
  // row with no unit may still hold minutes, in the unit it inherited.
  await sql`drop trigger policy_types_unit_kept on policy_types`.execute(db);
  await sql`drop function policy_types_unit_kept()`.execute(db);
  await sql`drop trigger policy_types_arrival_replaced on policy_types`.execute(
    db,
  );
  await sql`drop function policy_types_arrival_replaced()`.execute(db);
  // Any row the expand's copy missed takes its unit from the old column.
  await sql`
    update policy_types set unit = arrival_unit
    where unit is null and arrival_unit is not null
  `.execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_arrival_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_unit_amounts_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("arrival_unit")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_arrival_check",
      sql`
        (window_opens_weeks is null and arrival_allowance is null
          and arrival_allowance_several is null and window_closes is null
          and window_closes_unit is null and most_blocks is null)
        or (window_opens_weeks is not null and unit is not null
          and not withdrawn and approval
          and backdating = 'unlimited' and not counts
          and window_closes is not null and window_closes_unit is not null
          and (arrival_allowance is not null or arrival_allowance_several is null)
          and (unit <> 'weeks' or (
            arrival_allowance = trunc(arrival_allowance)
            and arrival_allowance_several = trunc(arrival_allowance_several)) is not false)
          and window_closes <= case window_closes_unit
            when 'weeks' then 939 when 'months' then 216 else 18 end)
      `,
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_unit_amounts_check",
      sql`
        (unit is distinct from 'weeks' or window_opens_weeks is not null)
        and case
          when unit = 'hours' then ${amountsInHours}
          when unit is null then (${amountsInHours}) or (${amountsInDays})
          else ${amountsInDays}
        end
      `,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_unit_amounts_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_arrival_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addColumn("arrival_unit", "text", (col) =>
      col.check(sql`arrival_unit in ('weeks', 'days')`),
    )
    .execute();
  await sql`
    update policy_types
    set arrival_unit = case when unit = 'weeks' then 'weeks' else 'days' end
    where window_opens_weeks is not null
  `.execute(db);
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_arrival_check",
      sql`
        (arrival_unit is null and arrival_allowance is null
          and arrival_allowance_several is null and window_opens_weeks is null
          and window_closes is null and window_closes_unit is null
          and most_blocks is null)
        or (arrival_unit is not null and not withdrawn and approval
          and backdating = 'unlimited' and not counts
          and window_opens_weeks is not null and window_closes is not null
          and window_closes_unit is not null
          and (arrival_allowance is not null or arrival_allowance_several is null)
          and (arrival_unit = 'days' or (
            arrival_allowance = trunc(arrival_allowance)
            and arrival_allowance_several = trunc(arrival_allowance_several)) is not false)
          and window_closes <= case window_closes_unit
            when 'weeks' then 939 when 'months' then 216 else 18 end)
      `,
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_unit_amounts_check",
      sql`
        (unit is distinct from 'weeks' or arrival_unit is not distinct from 'weeks')
        and case
          when unit = 'hours' then ${amountsInHours}
          when unit is null then (${amountsInHours}) or (${amountsInDays})
          else ${amountsInDays}
        end
      `,
    )
    .execute();
  await sql`
    create function policy_types_arrival_replaced() returns trigger
    language plpgsql as $$
    begin
      if new.arrival_unit is not null
        and new.arrival_unit is not distinct from old.arrival_unit
        and (new.withdrawn or new.counts or not new.approval
          or new.backdating is distinct from 'unlimited') then
        new.arrival_unit := null;
        new.arrival_allowance := null;
        new.arrival_allowance_several := null;
        new.window_opens_weeks := null;
        new.window_closes := null;
        new.window_closes_unit := null;
        new.most_blocks := null;
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger policy_types_arrival_replaced before update on policy_types
    for each row execute function policy_types_arrival_replaced()
  `.execute(db);
  await sql`
    create function policy_types_unit_kept() returns trigger
    language plpgsql as $$
    begin
      if new.unit is not distinct from old.unit
        and new.arrival_unit is distinct from old.arrival_unit
        and not (new.unit = 'hours' and new.arrival_unit = 'days') then
        new.unit := coalesce(new.arrival_unit,
          case when new.unit = 'weeks' then 'days' else new.unit end);
      end if;
      if new.unit = 'hours' and old.unit = 'hours'
        and (new.allowance is not null or new.carry_over_cap is not null
          or new.arrival_allowance is not null) then
        new.unit := 'days';
      end if;
      if new.unit is distinct from 'hours'
        and (new.unit is not null or new.allowance is not null
          or new.carry_over_cap is not null
          or not coalesce(new.counts, false)) then
        new.allowance_minutes := null;
        new.carry_over_cap_minutes := null;
        new.arrival_allowance_minutes := null;
        new.arrival_allowance_several_minutes := null;
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger policy_types_unit_kept before update on policy_types
    for each row execute function policy_types_unit_kept()
  `.execute(db);
}
