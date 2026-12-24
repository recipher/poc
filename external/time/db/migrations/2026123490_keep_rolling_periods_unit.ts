import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type counted per Rolling period that leaves its unit to the layers
  // above (ADR 0103) has its Allowance in the unit they came to when it was
  // written. The server a deploy behind doesn't know such a row, so it
  // could change that unit, and 5 days would read as 5 minutes. Refuses any
  // write that would leave one so, as the server that knows them does
  // itself, naming the Policies. The unit comes from the nearest layer
  // above that sets one, days where none does or the nearest withdraws it.
  await sql`
    create function policy_types_rolling_unit_kept() returns trigger
    language plpgsql as $$
    begin
      if exists (
        select from policy_types rolling
        join policies its on its.id = rolling.policy_id and not its.removed
        left join policies country on its.account_id is not null
          and country.country = its.country and country.account_id is null
          and not country.removed
        left join policy_types middle on middle.policy_id = country.id
          and middle.type_id = rolling.type_id
        left join policies base on its.country is not null
          and base.country is null and not base.removed
        left join policy_types top on top.policy_id = base.id
          and top.type_id = rolling.type_id
        where rolling.type_id = coalesce(new.type_id, old.type_id)
          and rolling.rolling_runs is not null and rolling.unit is null
          and (rolling.rolling_allowance is null) <> (
            case when middle.withdrawn then 'days'
              else coalesce(middle.unit, top.unit, 'days') end = 'hours')
      ) then
        raise exception 'a Policy below leaves its unit to this one, its Rolling period''s Allowance in the unit it has'
          using errcode = 'restrict_violation';
      end if;
      return null;
    end
    $$
  `.execute(db);
  await sql`
    create trigger policy_types_rolling_unit_kept
    after insert or update or delete on policy_types
    for each row execute function policy_types_rolling_unit_kept()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger policy_types_rolling_unit_kept on policy_types`.execute(
    db,
  );
  await sql`drop function policy_types_rolling_unit_kept()`.execute(db);
}
