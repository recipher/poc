import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Worker's Country and Region now say which HR teams cover it (ADR
  // 0123), so a change to either enqueues its tuples too, and each state
  // names them. Expand only (ADR 0012): a drain one deploy behind reads
  // `email` and `accountId` as before, and ignores the rest.
  await sql`
    create or replace function enqueue_worker_tuples() returns trigger
    language plpgsql as $$
    begin
      insert into tuple_outbox (record_id, before, after) values (
        new.id,
        case when tg_op = 'UPDATE'
          then jsonb_build_object(
            'email', old.email, 'accountId', old.account_id,
            'country', old.country, 'region', old.region
          )
        end,
        jsonb_build_object(
          'email', new.email, 'accountId', new.account_id,
          'country', new.country, 'region', new.region
        )
      );
      return null;
    end
    $$`.execute(db);
  await sql`drop trigger workers_enqueue_tuples_on_update on workers`.execute(
    db,
  );
  await sql`
    create trigger workers_enqueue_tuples_on_update
    after update of email, account_id, country, region on workers
    for each row
    when (old.email is distinct from new.email
      or old.account_id is distinct from new.account_id
      or old.country is distinct from new.country
      or old.region is distinct from new.region)
    execute function enqueue_worker_tuples()`.execute(db);

  // The backfill (ADR 0034): enqueues every existing Worker, Unallocated
  // and Archived ones too, for the migrator's drain, or the sweep, to link
  // to its Country and Region.
  await sql`
    insert into tuple_outbox (record_id, after)
    select id, jsonb_build_object(
      'email', email, 'accountId', account_id,
      'country', country, 'region', region
    )
    from workers
    order by id`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger workers_enqueue_tuples_on_update on workers`.execute(
    db,
  );
  await sql`
    create trigger workers_enqueue_tuples_on_update
    after update of email, account_id on workers
    for each row
    when (old.email is distinct from new.email
      or old.account_id is distinct from new.account_id)
    execute function enqueue_worker_tuples()`.execute(db);
  await sql`
    create or replace function enqueue_worker_tuples() returns trigger
    language plpgsql as $$
    begin
      insert into tuple_outbox (record_id, before, after) values (
        new.id,
        case when tg_op = 'UPDATE'
          then jsonb_build_object('email', old.email, 'accountId', old.account_id)
        end,
        jsonb_build_object('email', new.email, 'accountId', new.account_id)
      );
      return null;
    end
    $$`.execute(db);
}
