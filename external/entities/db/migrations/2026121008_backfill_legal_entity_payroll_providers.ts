import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>`, no App code, and
// plain SQL.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Every Legal Entity has a Payroll provider, so if any, Archived or not,
  // has none, one Internal Payroll provider named "Unassigned", in GB, is
  // added by System, with its Added Change in Entities' History, record
  // kind `payroll-provider`, its fields as the App's Changes key them. Each
  // id is a ULID made here: the time in ms, then 80 random bits, in
  // Crockford's base 32. One already called that in GB is used instead.
  // Production starts empty, so it adds nothing there.
  await sql`
    with random as (
      select
        B'00'
          || substring((floor(extract(epoch from now()) * 1000)::bigint)::bit(64) from 17 for 48)
          || ('x' || encode(substring(uuid_send(gen_random_uuid()) from 1 for 10), 'hex'))::bit(80)
          as bits,
        B'00'
          || substring((floor(extract(epoch from now()) * 1000)::bigint)::bit(64) from 17 for 48)
          || ('x' || encode(substring(uuid_send(gen_random_uuid()) from 1 for 10), 'hex'))::bit(80)
          as change_bits
      where exists (
        select from legal_entities where payroll_provider_id is null
      )
    ),
    ids as (
      select
        (
          select string_agg(
            substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', substring(bits from i * 5 + 1 for 5)::int + 1, 1),
            '' order by i
          )
          from generate_series(0, 25) as i
        ) as payroll_provider_id,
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
      insert into payroll_providers (id, name, kind, country, created_by, updated_by)
      select
        payroll_provider_id,
        'Unassigned',
        'internal',
        'GB',
        jsonb_build_object('id', 'system', 'name', 'System', 'email', ''),
        jsonb_build_object('id', 'system', 'name', 'System', 'email', '')
      from ids
      on conflict do nothing
      returning id, version
    )
    insert into history (id, record_kind, record_id, version, kind, author, before, after)
    select
      ids.change_id,
      'payroll-provider',
      added.id,
      added.version,
      'added',
      jsonb_build_object('id', 'system', 'name', 'System', 'email', ''),
      null,
      jsonb_build_object(
        'name', 'Unassigned',
        'kind', 'internal',
        'country', 'GB',
        'archived', false
      )
    from added
    join ids on ids.payroll_provider_id = added.id
  `.execute(db);

  // Each Legal Entity without one is pointed at it: not a write to the
  // Legal Entity, so no version, no Change and no Event.
  await sql`
    update legal_entities
    set payroll_provider_id = (
      select id from payroll_providers
      where country = 'GB' and lower(name) = 'unassigned'
    )
    where payroll_provider_id is null
  `.execute(db);
}

// Nothing to undo: the Legal Entities keep the Payroll provider it gave them.
export async function down(): Promise<void> {}
