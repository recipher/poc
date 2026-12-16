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
  // A row with no unit leaves it to the layers above, its amounts in the
  // unit they came to when it was written (ADR 0086): in hours, the
  // minutes columns. A column still never changes its meaning, and a row
  // sets one unit's columns only. Expand only (ADR 0012): the server a
  // deploy behind writes no unit and days, which still passes.
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_unit_amounts_check")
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
  // Where the server a deploy behind writes days, or stops it counting,
  // over a row with no unit in hours, its minutes go, as they do over a
  // row in days.
  await sql`
    create or replace function policy_types_unit_kept() returns trigger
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
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    create or replace function policy_types_unit_kept() returns trigger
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
      if new.unit is distinct from 'hours' then
        new.allowance_minutes := null;
        new.carry_over_cap_minutes := null;
        new.arrival_allowance_minutes := null;
        new.arrival_allowance_several_minutes := null;
      end if;
      return new;
    end
    $$
  `.execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_unit_amounts_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_unit_amounts_check",
      sql`
        (unit is distinct from 'weeks' or arrival_unit is not distinct from 'weeks')
        and case when unit = 'hours' then ${amountsInHours}
          else ${amountsInDays}
        end
      `,
    )
    .execute();
}
