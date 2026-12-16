import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Every counted day so far was counted with each Working day 8h long, as
  // no Working pattern or other Standard day exists yet: its minutes are
  // its amount × 480, what a Recount would give. Rows that have minutes
  // are left alone.
  await sql`update time_off_days set minutes = amount * 480 where minutes is null`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(): Promise<void> {
  // Nothing to undo: the previous migration's down drops the column.
}
