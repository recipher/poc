import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Requirement may ask for a total instead of a Block (ADR 0099): one more
  // kind of Scheduling rule, its length a Block's, one at most for a Type
  // in a Policy. The checks there already keep it from having a Season
  // (2026123350) or being tied to anything (2026123360). Notice may be tied
  // only to a Requirement of a Block: `tied_kind`, that kind wherever
  // there's a tie, is part of the foreign key, which goes by the kind as
  // well as the id. Expand only (ADR 0012): the server a deploy behind
  // writes only the kinds it knows, and never names the generated column.
  await sql`
    alter table policy_type_scheduling_rules
      drop constraint policy_type_scheduling_rules_kind_check,
      add constraint policy_type_scheduling_rules_kind_check
        check (kind in ('requirement', 'total', 'mostInOneBlock', 'shortestBlock', 'notice')),
      add column tied_kind text
        generated always as (case when tied_to is not null then 'requirement' end) stored
  `.execute(db);
  await sql`
    create unique index policy_type_scheduling_rules_total_key
    on policy_type_scheduling_rules (policy_id, type_id)
    where kind = 'total'
  `.execute(db);
  await sql`
    create unique index policy_type_scheduling_rules_id_kind_key
    on policy_type_scheduling_rules (policy_id, type_id, id, kind)
  `.execute(db);
  await sql`
    alter table policy_type_scheduling_rules
      drop constraint policy_type_scheduling_rules_tied_to_fkey,
      add constraint policy_type_scheduling_rules_tied_to_fkey
        foreign key (policy_id, type_id, tied_to, tied_kind)
        references policy_type_scheduling_rules (policy_id, type_id, id, kind)
        on delete cascade
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    delete from policy_type_scheduling_rules where kind = 'total'
  `.execute(db);
  await sql`
    alter table policy_type_scheduling_rules
      drop constraint policy_type_scheduling_rules_tied_to_fkey,
      add constraint policy_type_scheduling_rules_tied_to_fkey
        foreign key (policy_id, type_id, tied_to)
        references policy_type_scheduling_rules (policy_id, type_id, id)
        on delete cascade,
      drop column tied_kind,
      drop constraint policy_type_scheduling_rules_kind_check,
      add constraint policy_type_scheduling_rules_kind_check
        check (kind in ('requirement', 'mostInOneBlock', 'shortestBlock', 'notice'))
  `.execute(db);
  await sql`drop index policy_type_scheduling_rules_id_kind_key`.execute(db);
  await sql`drop index policy_type_scheduling_rules_total_key`.execute(db);
}
