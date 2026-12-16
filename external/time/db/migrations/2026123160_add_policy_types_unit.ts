import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type's unit in a Policy (ADR 0086): days, hours, or weeks for a Type
  // counted per Arrival, null to leave it to the layer above. Its amounts
  // in hours go in sibling `…_minutes` columns, whole minutes, and a column
  // never changes its meaning: a row in hours sets only the minutes
  // columns, any other only the day (or week) columns. Expand only (ADR
  // 0012): the server a deploy behind writes no unit and no minutes, which
  // reads as days. `arrival_unit` is still written beside `unit` ('days'
  // for a Type counted per Arrival in hours) until the contract drops it.
  await db.schema
    .alterTable("policy_types")
    .addColumn("unit", "text", (col) =>
      col.check(sql`unit in ('days', 'hours', 'weeks')`),
    )
    .addColumn("allowance_minutes", "integer", (col) =>
      col.check(sql`allowance_minutes >= 0`),
    )
    .addColumn("carry_over_cap_minutes", "integer", (col) =>
      col.check(sql`carry_over_cap_minutes >= 1`),
    )
    .addColumn("arrival_allowance_minutes", "integer", (col) =>
      col.check(sql`arrival_allowance_minutes >= 0`),
    )
    .addColumn("arrival_allowance_several_minutes", "integer", (col) =>
      col.check(sql`arrival_allowance_several_minutes >= 0`),
    )
    .execute();

  // The older checks asked for the day columns: they now take either.
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_whole_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_whole_check",
      sql`
        (withdrawn and approval is null and backdating is null
          and backdating_days is null and counts is null and allowance is null
          and allowance_minutes is null)
        or (not withdrawn and approval is not null and backdating is not null
          and counts is not null
          and (backdating = 'days') = (backdating_days is not null)
          and counts = (allowance is not null or allowance_minutes is not null))
      `,
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_carry_over_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_carry_over_check",
      sql`
        (counts or (carry_over_cap is null and carry_over_cap_minutes is null
          and carry_over_expiry_months is null and not carry_over_deficit))
        and (carry_over_expiry_months is null or carry_over_cap is not null
          or carry_over_cap_minutes is not null)
      `,
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_unit_amounts_check",
      sql`
        (unit is distinct from 'weeks' or arrival_unit is not distinct from 'weeks')
        and case when unit = 'hours'
          then allowance is null and carry_over_cap is null
            and arrival_allowance is null and arrival_allowance_several is null
            and (arrival_allowance_minutes is not null
              or arrival_allowance_several_minutes is null)
          else allowance_minutes is null and carry_over_cap_minutes is null
            and arrival_allowance_minutes is null
            and arrival_allowance_several_minutes is null
        end
      `,
    )
    .execute();

  // The server a deploy behind writes neither `unit` nor minutes. Where it
  // changes `arrival_unit`, `unit` follows it, but for a Type counted per
  // Arrival in hours, whose `arrival_unit` reads 'days'. Where it writes
  // amounts in days over a row in hours, the row is in days again: its
  // minutes go, so a column never holds the other unit.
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
  // After `policy_types_arrival_replaced`, by name, so it sees its clearing.
  await sql`
    create trigger policy_types_unit_kept before update on policy_types
    for each row execute function policy_types_unit_kept()
  `.execute(db);

  // The setting an Arrival fixed may be in hours: its amounts in minutes.
  await sql`
    alter table arrival_types drop constraint arrival_types_unit_check
  `.execute(db);
  await db.schema
    .alterTable("arrival_types")
    .addColumn("allowance_minutes", "integer", (col) =>
      col.check(sql`allowance_minutes >= 0`),
    )
    .addColumn("allowance_several_minutes", "integer", (col) =>
      col.check(sql`allowance_several_minutes >= 0`),
    )
    .execute();
  await db.schema
    .alterTable("arrival_types")
    .addCheckConstraint(
      "arrival_types_unit_check",
      sql`
        unit in ('weeks', 'days', 'hours')
        and case when unit = 'hours'
          then allowance is null and allowance_several is null
            and (allowance_minutes is not null
              or allowance_several_minutes is null)
          else allowance_minutes is null and allowance_several_minutes is null
        end
      `,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("arrival_types")
    .dropConstraint("arrival_types_unit_check")
    .execute();
  await db.schema
    .alterTable("arrival_types")
    .dropColumn("allowance_minutes")
    .dropColumn("allowance_several_minutes")
    .execute();
  await sql`
    alter table arrival_types add constraint arrival_types_unit_check
      check (unit in ('weeks', 'days'))
  `.execute(db);
  await sql`drop trigger policy_types_unit_kept on policy_types`.execute(db);
  await sql`drop function policy_types_unit_kept()`.execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_unit_amounts_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_carry_over_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_carry_over_check",
      sql`
        (counts or (carry_over_cap is null
          and carry_over_expiry_months is null and not carry_over_deficit))
        and (carry_over_expiry_months is null or carry_over_cap is not null)
      `,
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_whole_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_whole_check",
      sql`
        (withdrawn and approval is null and backdating is null
          and backdating_days is null and counts is null and allowance is null)
        or (not withdrawn and approval is not null and backdating is not null
          and counts is not null
          and (backdating = 'days') = (backdating_days is not null)
          and counts = (allowance is not null))
      `,
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("unit")
    .dropColumn("allowance_minutes")
    .dropColumn("carry_over_cap_minutes")
    .dropColumn("arrival_allowance_minutes")
    .dropColumn("arrival_allowance_several_minutes")
    .execute();
}
