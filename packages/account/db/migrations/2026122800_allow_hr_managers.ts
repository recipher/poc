import { type Kysely, sql } from "kysely";

const check = "account_members_roles_check";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A third Account role, HR manager (ADRs 0062, 0126). Expand only (ADR
  // 0012): the old server writes the two it knows, which still pass.
  await allowRoles(db, ["payroll_manager", "workforce_manager", "hr_manager"]);
}

// Fails while any member is an HR manager: take the role away first.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await allowRoles(db, ["payroll_manager", "workforce_manager"]);
}

/** Replaces the check on `roles` with one allowing `roles` alone. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function allowRoles(db: Kysely<any>, roles: string[]) {
  await db.schema.alterTable("account_members").dropConstraint(check).execute();
  await db.schema
    .alterTable("account_members")
    .addCheckConstraint(
      check,
      sql`roles <@ array[${sql.join(roles.map((role) => sql.lit(role)))}]::text[]`,
    )
    .execute();
}
