import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The server a deploy behind fixes a Carry-over again knowing nothing of
  // its Protected days: a late change to the closed year's leave can leave
  // less than they hold, and the old check would refuse its write. The
  // server that knows them puts them right when it next fixes the
  // Carry-over. Loosen only (ADR 0012): every row the old server writes
  // now passes.
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_protected_days_left_check")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // Not valid: rows the old server wrote meanwhile may break it.
  await sql`alter table carry_overs add constraint carry_overs_protected_days_left_check check (protected_days <= greatest(left_over, 0)) not valid`.execute(
    db,
  );
}
