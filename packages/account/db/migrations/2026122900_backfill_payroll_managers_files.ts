import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Payroll managers are given Files, `app:files#payroll_manager`, from this
  // deploy on (ADR 0111). This enqueues every Account that has one, Archived
  // ones too, for the migrator's drain, or the sweep, to write it for those
  // there already. Each row is what the trigger on `accounts` writes, so a
  // drain one deploy behind can read it, though it writes nothing on Files:
  // if one takes a row first, the reconcile puts that right.
  await sql`
    insert into tuple_outbox (record_id, after)
    select id, jsonb_build_object(
      'ownerEmail', owner_email,
      'country', country,
      'region', region
    )
    from accounts
    where exists (
      select from account_members
      where account_id = accounts.id and 'payroll_manager' = any(roles)
    )
    order by id`.execute(db);
}

// Nothing to undo: a drain only ever writes the Accounts' current state.
export async function down(): Promise<void> {}
