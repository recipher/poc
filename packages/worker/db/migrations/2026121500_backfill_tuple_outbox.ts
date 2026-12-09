import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The backfill (ADR 0034): enqueues every existing Worker, Archived ones
  // too, for the migrator's drain, or the sweep, to write its tuples.
  await sql`
    insert into tuple_outbox (record_id, after)
    select id, jsonb_build_object('email', email, 'accountId', account_id)
    from workers
    order by id`.execute(db);
}

// Nothing to undo: a drain only ever writes the Workers' current state.
export async function down(): Promise<void> {}
