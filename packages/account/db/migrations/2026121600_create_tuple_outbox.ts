import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Accounts whose FGA tuples are to be written (ADR 0034), until a drain
  // has written them (`@poc/fga/server`). Expand only (ADR 0012): the old
  // server never reads it, and the trigger fills it for its writes too.
  await db.schema
    .createTable("tuple_outbox")
    .addColumn("id", "bigint", (col) =>
      col.primaryKey().generatedAlwaysAsIdentity(),
    )
    // The Account's id.
    .addColumn("record_id", "text", (col) => col.notNull())
    // The Account's Owner as it was (none on insert) and as the write left
    // it: `{ email }`.
    .addColumn("before", "jsonb")
    .addColumn("after", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();
  // `migrate` lets `account_app` delete from it once it exists, as a drain
  // deletes the rows it wrote.

  // Every path that changes an Account's Owner enqueues, so none can
  // forget: the App's writes, an Email change's moves, the seed, and
  // hand-written SQL.
  await sql`
    create function enqueue_account_tuples() returns trigger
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
  await sql`
    create trigger accounts_enqueue_tuples_on_insert
    after insert on accounts
    for each row execute function enqueue_account_tuples()`.execute(db);
  await sql`
    create trigger accounts_enqueue_tuples_on_update
    after update of owner_email on accounts
    for each row
    when (old.owner_email is distinct from new.owner_email)
    execute function enqueue_account_tuples()`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger accounts_enqueue_tuples_on_update on accounts`.execute(
    db,
  );
  await sql`drop trigger accounts_enqueue_tuples_on_insert on accounts`.execute(
    db,
  );
  await sql`drop function enqueue_account_tuples()`.execute(db);
  await db.schema.dropTable("tuple_outbox").execute();
}
