import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What each Operations team does (ADR 0123). Every team there is already
  // runs payroll, as does one a server a deploy behind adds, naming no kind
  // (ADR 0012), so the default gives both `payroll`.
  await db.schema
    .alterTable("operations_teams")
    .addColumn("kind", "text", (col) => col.notNull().defaultTo("payroll"))
    .execute();
  await db.schema
    .alterTable("operations_teams")
    .addCheckConstraint(
      "operations_teams_kind_check",
      sql`kind in ('payroll', 'hr', 'finance', 'onboarding', 'account')`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("operations_teams").dropColumn("kind").execute();
}
