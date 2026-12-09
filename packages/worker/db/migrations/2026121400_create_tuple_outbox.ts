import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Workers whose FGA tuples are to be written (ADR 0034), until a drain
  // has written them (`@poc/fga/server`). Expand only (ADR 0012): the old
  // server never reads it, and the trigger fills it for its writes too.
  await db.schema
    .createTable("tuple_outbox")
    .addColumn("id", "bigint", (col) =>
      col.primaryKey().generatedAlwaysAsIdentity(),
    )
    // The Worker's id.
    .addColumn("record_id", "text", (col) => col.notNull())
    // The Worker's Owner and Account as they were (none on insert) and as
    // the write left them: `{ email, accountId }`.
    .addColumn("before", "jsonb")
    .addColumn("after", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();
  // `migrate` lets `worker_app` delete from it once it exists, as a drain
  // deletes the rows it wrote.

  // Every path that changes a Worker's Owner or Account enqueues, so none
  // can forget: the App's writes, an Email change's moves, the seed, and
  // hand-written SQL.
  await sql`
    create function enqueue_worker_tuples() returns trigger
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
  await sql`
    create trigger workers_enqueue_tuples_on_insert
    after insert on workers
    for each row execute function enqueue_worker_tuples()`.execute(db);
  await sql`
    create trigger workers_enqueue_tuples_on_update
    after update of email, account_id on workers
    for each row
    when (old.email is distinct from new.email
      or old.account_id is distinct from new.account_id)
    execute function enqueue_worker_tuples()`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger workers_enqueue_tuples_on_update on workers`.execute(
    db,
  );
  await sql`drop trigger workers_enqueue_tuples_on_insert on workers`.execute(
    db,
  );
  await sql`drop function enqueue_worker_tuples()`.execute(db);
  await db.schema.dropTable("tuple_outbox").execute();
}
