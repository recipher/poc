import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A User's Sessions are found by their Page views' User and Impersonator,
  // and so is what an erasure deletes.
  await db.schema
    .createIndex("page_views_user_sub")
    .on("page_views")
    .column("user_sub")
    .execute();
  await db.schema
    .createIndex("page_views_impersonator_sub")
    .on("page_views")
    .column("impersonator_sub")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex("page_views_impersonator_sub").execute();
  await db.schema.dropIndex("page_views_user_sub").execute();
}
