import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Announces every Account, Archived ones too, as `Account changed` by
  // System, so Worker's Account Copy learns each one's Owner email (ADR
  // 0035): a Copy row written before it kept them has none, and Worker
  // clears an Owner's cached Worker list only when it knows them. Each
  // Account's `version` goes up by one, as a receiver applies only a higher
  // one; nothing else changes, so it records no Change, carries no `before`,
  // and, by System, tells nobody (the Inbox's wording). The migrator's
  // publish step, or the sweep, publishes them. Expand only (ADR 0012): the
  // old server reads the Accounts as before.
  //
  // Each Event's id is a ULID made here, as the History's start makes its
  // Changes' ids: the time in ms, then 80 random bits, in Crockford's base
  // 32. Their order among themselves doesn't matter.
  await sql`
    with bumped as (
      update accounts
      set version = version + 1
      returning *
    ),
    identified as (
      select
        bumped.*,
        B'00'
          || substring((floor(extract(epoch from now()) * 1000)::bigint)::bit(64) from 17 for 48)
          || ('x' || encode(substring(uuid_send(gen_random_uuid()) from 1 for 10), 'hex'))::bit(80)
          as bits
      from bumped
    ),
    announced as (
      select
        (
          select string_agg(
            substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', substring(bits from i * 5 + 1 for 5)::int + 1, 1),
            '' order by i
          )
          from generate_series(0, 25) as i
        ) as event_id,
        identified.*
      from identified
    )
    insert into outbox (id, source, detail_type, detail)
    select
      event_id,
      'poc.account',
      'Account changed',
      jsonb_build_object(
        'id', event_id,
        'by', jsonb_build_object('id', 'system', 'name', 'System', 'email', ''),
        'account', jsonb_build_object(
          'id', id,
          'name', name,
          'ownerEmail', owner_email,
          'country', country,
          'plan', plan,
          'status', status,
          'customerSince', to_char(customer_since, 'YYYY-MM-DD'),
          'seats', seats,
          'archived', archived,
          'version', version,
          'updatedAt', to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'updatedBy', updated_by
        )
      )
    from announced
    order by id
  `.execute(db);
}

// Nothing to undo: the Events may be published already, and a higher
// `version` is still the Account's.
export async function down(): Promise<void> {}
