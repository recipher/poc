import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): the Operations team as a fourth Party a
  // Milestone can have. False by default, so every existing Milestone set
  // version keeps the Parties it had (ADR 0052), and the old server's
  // inserts, which don't know it, leave it unticked.
  await db.schema
    .alterTable("milestones")
    .addColumn("operations_team", "boolean", (col) =>
      col.notNull().defaultTo(false),
    )
    .execute();
  // A Milestone may now have the Operations team as its only Party, and
  // the Pay date still has its Legal Entity alone.
  await replaceChecks(
    db,
    sql`legal_entity or account or payroll_provider or operations_team`,
    sql`side <> 'pay-date' or (days = 0 and role is null and legal_entity and not account and not payroll_provider and not operations_team)`,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await replaceChecks(
    db,
    sql`legal_entity or account or payroll_provider`,
    sql`side <> 'pay-date' or (days = 0 and role is null and legal_entity and not account and not payroll_provider)`,
  );
  await db.schema
    .alterTable("milestones")
    .dropColumn("operations_team")
    .execute();
}

/** Replaces the Milestones' Parties check and Pay date check. */
async function replaceChecks(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: Kysely<any>,
  parties: ReturnType<typeof sql>,
  payDate: ReturnType<typeof sql>,
) {
  for (const check of [
    "milestones_parties_check",
    "milestones_pay_date_check",
  ]) {
    await db.schema.alterTable("milestones").dropConstraint(check).execute();
  }
  await db.schema
    .alterTable("milestones")
    .addCheckConstraint("milestones_parties_check", parties)
    .execute();
  await db.schema
    .alterTable("milestones")
    .addCheckConstraint("milestones_pay_date_check", payDate)
    .execute();
}
