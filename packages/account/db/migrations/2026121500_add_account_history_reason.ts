import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Why a Change was made, when its Author alone doesn't say: `Email change`
  // for an Account's Owner email System moved (ADR 0031). As
  // `@poc/history`'s `historyReasonMigration`. Expand only (ADR 0012): the
  // old server neither writes nor reads it.
  await db.schema.alterTable("history").addColumn("reason", "text").execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("history").dropColumn("reason").execute();
}
