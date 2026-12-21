import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Scheduling rule may be a Requirement (ADR 0099): a Block of at least
  // its length in the Leave year, any number of them to a Type. Each rule
  // gets an id, the same across saves, so that a notice Limit can be tied
  // to a Requirement and a Requirement known again when its reminder is
  // sent. The rows a server a deploy behind writes, Limits only, get one
  // by its default, as the rows already there do. The check lists every
  // kind, notice's (2026123330) included. Expand only (ADR 0012):
  // a wider check and a column the old server never reads.
  await sql`
    alter table policy_type_scheduling_rules
      drop constraint policy_type_scheduling_rules_kind_check,
      add constraint policy_type_scheduling_rules_kind_check
        check (kind in ('requirement', 'mostInOneBlock', 'shortestBlock', 'notice')),
      add column id text not null default gen_random_uuid()::text
  `.execute(db);
  await sql`
    create unique index policy_type_scheduling_rules_id_key
    on policy_type_scheduling_rules (policy_id, type_id, id)
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    delete from policy_type_scheduling_rules where kind = 'requirement'
  `.execute(db);
  await sql`
    alter table policy_type_scheduling_rules
      drop column id,
      drop constraint policy_type_scheduling_rules_kind_check,
      add constraint policy_type_scheduling_rules_kind_check
        check (kind in ('mostInOneBlock', 'shortestBlock', 'notice'))
  `.execute(db);
}
