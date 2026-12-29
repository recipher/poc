import type { Kysely } from "kysely";

import { up as createWorkingWeeks } from "./2026121015_create_working_weeks.ts";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Contract (ADR 0012), once every stage runs a server that reads
  // `working_week_copies` and never `working_weeks`: Holidays keeps each
  // Country's Working week (ADR 0122). Their Changes stay in `history`, and
  // each Schedule keeps its own `working_weeks` column.
  await db.schema.dropTable("working_weeks").execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // The rows are gone: the table comes back empty.
  await createWorkingWeeks(db);
}
