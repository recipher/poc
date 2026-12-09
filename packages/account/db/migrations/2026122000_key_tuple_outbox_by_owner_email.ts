import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The tuple outbox's states name the Owner email by its column, as
  // `{ ownerEmail }`, not `{ email }`: the trigger writes the new key, and
  // the rows waiting are rekeyed. A drain one deploy behind reads no Owner
  // from a rekeyed row's before, so leaves an old Owner's tuples for the
  // reconcile; it still writes each Account's tuples as its row is now.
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
  await rekey(db, "email", "ownerEmail");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    create or replace function enqueue_account_tuples() returns trigger
    language plpgsql as $$
    begin
      insert into tuple_outbox (record_id, before, after) values (
        new.id,
        case when tg_op = 'UPDATE'
          then jsonb_build_object('email', old.owner_email)
        end,
        jsonb_build_object('email', new.owner_email)
      );
      return null;
    end
    $$`.execute(db);
  await rekey(db, "ownerEmail", "email");
}

/** Renames the key `from` to `to` in every waiting row's before and after. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rekey(db: Kysely<any>, from: string, to: string) {
  for (const column of ["before", "after"]) {
    await sql`
      update tuple_outbox
      set ${sql.ref(column)} = (${sql.ref(column)} - ${from}::text)
        || jsonb_build_object(${to}::text, ${sql.ref(column)} -> ${from}::text)
      where ${sql.ref(column)} ? ${from}::text`.execute(db);
  }
}
