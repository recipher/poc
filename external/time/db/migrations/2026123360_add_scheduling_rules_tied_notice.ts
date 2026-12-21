import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A notice Limit may be tied to one of its Type's Requirements (ADR
  // 0099), by the Requirement's id (2026123340), and goes with it: a
  // Requirement's row deleted deletes the notice tied to it. A Type has
  // one untied notice and one tied to each Requirement, so the one-notice
  // index (2026123330) widens to one per tie, keeping its name. Expand
  // only (ADR 0012): a column the server a deploy behind never reads,
  // null in every row it writes, and a looser index.
  await sql`
    alter table policy_type_scheduling_rules
      add column tied_to text,
      add constraint policy_type_scheduling_rules_tied_to_check
        check (tied_to is null or kind = 'notice'),
      add constraint policy_type_scheduling_rules_tied_to_fkey
        foreign key (policy_id, type_id, tied_to)
        references policy_type_scheduling_rules (policy_id, type_id, id)
        on delete cascade
  `.execute(db);
  await sql`drop index policy_type_scheduling_rules_notice_key`.execute(db);
  await sql`
    create unique index policy_type_scheduling_rules_notice_key
    on policy_type_scheduling_rules (policy_id, type_id, coalesce(tied_to, ''))
    where kind = 'notice'
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    delete from policy_type_scheduling_rules where tied_to is not null
  `.execute(db);
  await sql`drop index policy_type_scheduling_rules_notice_key`.execute(db);
  await sql`
    create unique index policy_type_scheduling_rules_notice_key
    on policy_type_scheduling_rules (policy_id, type_id)
    where kind = 'notice'
  `.execute(db);
  await sql`
    alter table policy_type_scheduling_rules
      drop constraint policy_type_scheduling_rules_tied_to_fkey,
      drop constraint policy_type_scheduling_rules_tied_to_check,
      drop column tied_to
  `.execute(db);
}
