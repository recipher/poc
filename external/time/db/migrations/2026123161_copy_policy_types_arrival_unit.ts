import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type counted per Arrival takes its unit from `arrival_unit`. Every
  // other row is left null, to inherit: no layer sets hours yet, so every
  // stack comes to days, as the Default's Types do where none sets a unit.
  // Rows that have a unit already keep it, so the copy may run again.
  await sql`
    update policy_types set unit = arrival_unit
    where unit is null and arrival_unit is not null
  `.execute(db);
}

export async function down(): Promise<void> {
  // Nothing to undo: dropping the column drops the copy.
}
