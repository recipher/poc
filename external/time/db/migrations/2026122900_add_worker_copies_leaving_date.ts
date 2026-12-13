import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Worker's last day employed, from Worker's Events: none until one is
  // set. Expand only (ADR 0012): a nullable column the old server never
  // writes, and Worker's next Event or announce fills it.
  await db.schema
    .alterTable("worker_copies")
    .addColumn("leaving_date", "date")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("worker_copies")
    .dropColumn("leaving_date")
    .execute();
}
