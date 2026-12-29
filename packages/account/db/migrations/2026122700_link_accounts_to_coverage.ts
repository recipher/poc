import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // An Account is linked in FGA to its Country's and its Region's `coverage`
  // (ADR 0123), so a change to either enqueues, as one to its Owner does,
  // and each state names all three. Additive (ADR 0012): a drain one deploy
  // behind still reads `ownerEmail` and ignores the rest, so a row it takes
  // leaves the Account's links as they were.
  await sql`
    create or replace function enqueue_account_tuples() returns trigger
    language plpgsql as $$
    begin
      insert into tuple_outbox (record_id, before, after) values (
        new.id,
        case when tg_op = 'UPDATE'
          then jsonb_build_object(
            'ownerEmail', old.owner_email,
            'country', old.country,
            'region', old.region
          )
        end,
        jsonb_build_object(
          'ownerEmail', new.owner_email,
          'country', new.country,
          'region', new.region
        )
      );
      return null;
    end
    $$`.execute(db);
  await sql`
    create or replace trigger accounts_enqueue_tuples_on_update
    after update of owner_email, country, region on accounts
    for each row
    when (old.owner_email is distinct from new.owner_email
      or old.country is distinct from new.country
      or old.region is distinct from new.region)
    execute function enqueue_account_tuples()`.execute(db);

  // The backfill: enqueues every existing Account, Archived ones too, for
  // the migrator's drain, or the sweep, to link.
  await sql`
    insert into tuple_outbox (record_id, after)
    select id, jsonb_build_object(
      'ownerEmail', owner_email,
      'country', country,
      'region', region
    )
    from accounts
    order by id`.execute(db);
}

// The rows waiting stay: a drain without the links ignores what they add.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    create or replace trigger accounts_enqueue_tuples_on_update
    after update of owner_email on accounts
    for each row
    when (old.owner_email is distinct from new.owner_email)
    execute function enqueue_account_tuples()`.execute(db);
  await sql`
    create or replace function enqueue_account_tuples() returns trigger
    language plpgsql as $$
    begin
      insert into tuple_outbox (record_id, before, after) values (
        new.id,
        case when tg_op = 'UPDATE'
          then jsonb_build_object('ownerEmail', old.owner_email)
        end,
        jsonb_build_object('ownerEmail', new.owner_email)
      );
      return null;
    end
    $$`.execute(db);
}
