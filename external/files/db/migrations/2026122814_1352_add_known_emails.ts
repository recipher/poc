import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Every email Files knows each person has had, lowercased, the one now
  // included, so that an Administrator finds them under any of them.
  await db.schema
    .alterTable("people")
    .addColumn("known_emails", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .execute();
  await sql`
    update people
    set known_emails = array_remove(array[email, previous_email], null)
  `.execute(db);
  // Whoever made a Download under an email, which it keeps as it was.
  await db.schema
    .createIndex("downloads_user_email_idx")
    .on("downloads")
    .expression(sql`lower(user_email)`)
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex("downloads_user_email_idx").execute();
  await db.schema.alterTable("people").dropColumn("known_emails").execute();
}
