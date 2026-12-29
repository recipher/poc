import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What each Operations team does (ADR 0123), as Entities announces it, so
  // unchecked here. One announced without a kind, or by a server a deploy
  // behind (ADR 0012), runs payroll.
  await db.schema
    .alterTable("operations_team_copies")
    .addColumn("kind", "text", (col) => col.notNull().defaultTo("payroll"))
    .execute();
  // One already held may have come with a kind that went unread. Its
  // `version` drops by 1, so that `Operations team announced`, which carries
  // the version it had, fills it in, while a late older Event still loses.
  await db
    .updateTable("operations_team_copies")
    .set((eb) => ({ version: eb("version", "-", 1) }))
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // The versions stay one lower: the next announcement brings them back.
  await db.schema
    .alterTable("operations_team_copies")
    .dropColumn("kind")
    .execute();
}
