import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>`, no App code, and
// plain SQL.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Every Legal Entity has a Pay group, so each one without, Archived or
  // not, gets one named "Monthly", Monthly, paid on the last day of the
  // period, by System, with its Added Change in Entities' History, record
  // kind `pay-group`, its fields as the App's Changes key them. Each id is
  // a ULID made here: the time in ms, then 80 random bits, in Crockford's
  // base 32. A Legal Entity that has a Pay group is left alone.
  await sql`
    with random as (
      select
        id as legal_entity_id,
        B'00'
          || substring((floor(extract(epoch from now()) * 1000)::bigint)::bit(64) from 17 for 48)
          || ('x' || encode(substring(uuid_send(gen_random_uuid()) from 1 for 10), 'hex'))::bit(80)
          as bits,
        B'00'
          || substring((floor(extract(epoch from now()) * 1000)::bigint)::bit(64) from 17 for 48)
          || ('x' || encode(substring(uuid_send(gen_random_uuid()) from 1 for 10), 'hex'))::bit(80)
          as change_bits
      from legal_entities
      where not exists (
        select from pay_groups where pay_groups.legal_entity_id = legal_entities.id
      )
    ),
    ids as (
      select
        legal_entity_id,
        (
          select string_agg(
            substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', substring(bits from i * 5 + 1 for 5)::int + 1, 1),
            '' order by i
          )
          from generate_series(0, 25) as i
        ) as pay_group_id,
        (
          select string_agg(
            substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', substring(change_bits from i * 5 + 1 for 5)::int + 1, 1),
            '' order by i
          )
          from generate_series(0, 25) as i
        ) as change_id
      from random
    ),
    added as (
      insert into pay_groups (id, legal_entity_id, name, frequency, rule_kind, created_by, updated_by)
      select
        pay_group_id,
        legal_entity_id,
        'Monthly',
        'monthly',
        'last-day',
        jsonb_build_object('id', 'system', 'name', 'System', 'email', ''),
        jsonb_build_object('id', 'system', 'name', 'System', 'email', '')
      from ids
      returning id, legal_entity_id, version
    )
    insert into history (id, record_kind, record_id, version, kind, author, before, after)
    select
      ids.change_id,
      'pay-group',
      added.id,
      added.version,
      'added',
      jsonb_build_object('id', 'system', 'name', 'System', 'email', ''),
      null,
      jsonb_build_object(
        'legalEntityId', added.legal_entity_id,
        'name', 'Monthly',
        'frequency', 'monthly',
        'periodStart', null,
        'rule', jsonb_build_object('kind', 'last-day'),
        'archived', false
      )
    from added
    join ids on ids.pay_group_id = added.id
  `.execute(db);
}

// Nothing to undo: the Pay groups it added are the Legal Entities' own now.
export async function down(): Promise<void> {}
