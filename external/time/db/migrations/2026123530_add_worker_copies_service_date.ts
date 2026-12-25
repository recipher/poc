import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The day a Worker's Length of service counts from, where that's before
  // their Start date (ADR 0105), from Worker's Events: none until one is
  // set. Expand only (ADR 0012): a nullable column the old server never
  // writes. One it hears is lost, as its version is no longer higher, so
  // this deploys before Worker offers the field.
  await db.schema
    .alterTable("worker_copies")
    .addColumn("service_date", "date")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("worker_copies")
    .dropColumn("service_date")
    .execute();
}
