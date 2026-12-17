import { sql, type Kysely } from "kysely";

/** A unit column: days or hours, days for every row written before it. */
const unitColumn = sql`text not null default 'days' check (unit in ('days', 'hours'))`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Adjustments, Carry-overs, their Protected day parts and Adjustments to
  // an Arrival keep the unit they were made or fixed in (ADR 0086): a
  // `unit`, days by default, and sibling `…_minutes` columns holding whole
  // minutes, set only in hours, the day columns set only in days. A column
  // never changes its meaning. Expand only (ADR 0012): the server a deploy
  // behind writes no unit and days, which still passes; the day columns
  // are only made nullable.
  await sql`alter table adjustments
    add column unit ${unitColumn},
    add column minutes integer check (minutes <> 0),
    alter column days drop not null,
    add constraint adjustments_unit_amount_check check (case when unit = 'hours'
      then minutes is not null and days is null
      else days is not null and minutes is null end)`.execute(db);

  await sql`alter table carry_overs
    add column unit ${unitColumn},
    add column cap_minutes integer check (cap_minutes >= 1),
    add column allowance_minutes integer check (allowance_minutes >= 0),
    add column left_over_minutes integer,
    add column minutes integer,
    add column protected_minutes integer check (protected_minutes >= 0),
    alter column allowance drop not null,
    alter column left_over drop not null,
    alter column days drop not null,
    alter column protected_days drop not null,
    drop constraint carry_overs_rule_check,
    add constraint carry_overs_rule_check check (expiry_months is null
      or cap is not null or cap_minutes is not null),
    add constraint carry_overs_unit_amounts_check check (case when unit = 'hours'
      then cap is null and allowance is null and left_over is null
        and days is null and protected_days is null
        and allowance_minutes is not null and left_over_minutes is not null
        and minutes is not null and protected_minutes is not null
      else cap_minutes is null and allowance_minutes is null
        and left_over_minutes is null and minutes is null
        and protected_minutes is null
        and allowance is not null and left_over is not null
        and days is not null and protected_days is not null end),
    add constraint carry_overs_carry_sum_minutes_check check (minutes = 0
      or minutes = case
        when left_over_minutes < 0
          then case when deficit_carries then left_over_minutes else 0 end
        when cap_minutes is null then 0
        else least(left_over_minutes - protected_minutes, cap_minutes)
      end)`.execute(db);

  // A part newly Protected in hours: the minutes its protecting Type's
  // Standing Time off stored in the closed year.
  await sql`alter table carry_over_protected_days
    add column unit ${unitColumn},
    add column covered_minutes integer check (covered_minutes >= 0),
    add column covered_in_weeks_minutes integer
      check (covered_in_weeks_minutes >= 0),
    add column minutes integer check (minutes >= 0),
    alter column days drop not null,
    drop constraint carry_over_protected_days_part_check,
    add constraint carry_over_protected_days_part_check check (case when passing
      then covered is null and covered_in_weeks is null
        and covered_minutes is null and covered_in_weeks_minutes is null
      when unit = 'hours'
        then covered_minutes is not null and covered_in_weeks_minutes is not null
          and covered_in_weeks_minutes <= covered_minutes
      else covered is not null and covered_in_weeks is not null
        and covered_in_weeks <= covered end),
    add constraint carry_over_protected_days_unit_amounts_check check (case when unit = 'hours'
      then days is null and covered is null and covered_in_weeks is null
        and minutes is not null
      else minutes is null and covered_minutes is null
        and covered_in_weeks_minutes is null and days is not null end)`.execute(
    db,
  );

  // An Arrival's setting fixed in hours takes Adjustments in minutes.
  await sql`alter table arrival_adjustments
    add column unit ${unitColumn},
    add column amount_minutes integer check (amount_minutes <> 0),
    drop constraint arrival_adjustments_something_check,
    add constraint arrival_adjustments_something_check check (amount is not null
      or amount_minutes is not null or extension_days is not null),
    add constraint arrival_adjustments_unit_amount_check check (case when unit = 'hours'
      then amount is null else amount_minutes is null end)`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`alter table arrival_adjustments
    drop constraint arrival_adjustments_unit_amount_check,
    drop constraint arrival_adjustments_something_check,
    add constraint arrival_adjustments_something_check
      check (amount is not null or extension_days is not null),
    drop column amount_minutes,
    drop column unit`.execute(db);
  await sql`alter table carry_over_protected_days
    drop constraint carry_over_protected_days_unit_amounts_check,
    drop constraint carry_over_protected_days_part_check,
    add constraint carry_over_protected_days_part_check check (case when passing
      then covered is null and covered_in_weeks is null
      else covered is not null and covered_in_weeks is not null
        and covered_in_weeks <= covered end),
    alter column days set not null,
    drop column minutes,
    drop column covered_in_weeks_minutes,
    drop column covered_minutes,
    drop column unit`.execute(db);
  await sql`alter table carry_overs
    drop constraint carry_overs_carry_sum_minutes_check,
    drop constraint carry_overs_unit_amounts_check,
    drop constraint carry_overs_rule_check,
    add constraint carry_overs_rule_check
      check (expiry_months is null or cap is not null),
    alter column protected_days set not null,
    alter column days set not null,
    alter column left_over set not null,
    alter column allowance set not null,
    drop column protected_minutes,
    drop column minutes,
    drop column left_over_minutes,
    drop column allowance_minutes,
    drop column cap_minutes,
    drop column unit`.execute(db);
  await sql`alter table adjustments
    drop constraint adjustments_unit_amount_check,
    alter column days set not null,
    drop column minutes,
    drop column unit`.execute(db);
}
