import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Every page finds the User's own Worker by their email, ignoring case:
  // a Worker's email is its Owner's.
  await db.schema
    .createIndex("worker_copies_email_idx")
    .on("worker_copies")
    .expression(sql`lower(email)`)
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex("worker_copies_email_idx").execute();
}
