import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Notice, a Limit not tied to any Requirement (ADR 0099): one more kind
  // of Scheduling rule, its length in whole days, weeks or months, months
  // its alone, at most a year. One untied notice for a Type in a Policy.
  // Expand only (ADR 0012): the checks widen, and the server a deploy
  // behind writes only the kinds it knows.
  await sql`
    alter table policy_type_scheduling_rules
      drop constraint policy_type_scheduling_rules_kind_check,
      add constraint policy_type_scheduling_rules_kind_check
        check (kind in ('mostInOneBlock', 'shortestBlock', 'notice')),
      drop constraint policy_type_scheduling_rules_length_unit_check,
      add constraint policy_type_scheduling_rules_length_unit_check
        check (length_unit in ('days', 'weeks', 'months')),
      drop constraint policy_type_scheduling_rules_length_check,
      add constraint policy_type_scheduling_rules_length_check
        check (length > 0 and case
          when kind = 'notice' then length = trunc(length) and case length_unit
            when 'months' then length <= 12
            when 'weeks' then length <= 52
            else length <= 366 end
          when length_unit = 'weeks' then length = trunc(length) and length <= 52
          when length_unit = 'days' then length * 2 = trunc(length * 2) and length <= 366
          else false end)
  `.execute(db);
  await sql`
    create unique index policy_type_scheduling_rules_notice_key
    on policy_type_scheduling_rules (policy_id, type_id)
    where kind = 'notice'
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`delete from policy_type_scheduling_rules where kind = 'notice'`.execute(
    db,
  );
  await sql`drop index policy_type_scheduling_rules_notice_key`.execute(db);
  await sql`
    alter table policy_type_scheduling_rules
      drop constraint policy_type_scheduling_rules_kind_check,
      add constraint policy_type_scheduling_rules_kind_check
        check (kind in ('mostInOneBlock', 'shortestBlock')),
      drop constraint policy_type_scheduling_rules_length_unit_check,
      add constraint policy_type_scheduling_rules_length_unit_check
        check (length_unit in ('days', 'weeks')),
      drop constraint policy_type_scheduling_rules_length_check,
      add constraint policy_type_scheduling_rules_length_check
        check (length > 0 and case length_unit
          when 'weeks' then length = trunc(length) and length <= 52
          else length * 2 = trunc(length * 2) and length <= 366 end)
  `.execute(db);
}
