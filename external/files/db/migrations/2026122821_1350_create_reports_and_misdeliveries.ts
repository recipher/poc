import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Reported and Misdelivery stand beside a Transfer's status (ADR 0115), on
  // its row, since a Download locks that row to learn whether it may go on.
  await db.schema
    .alterTable("transfers")
    // When it was Reported, until its sending side answers.
    .addColumn("reported_at", "timestamptz")
    // When its sending side said it was a Misdelivery, who did, and why.
    .addColumn("misdelivery_at", "timestamptz")
    .addColumn("misdelivery_by", "jsonb")
    .addColumn("misdelivery_reason", "text", (col) =>
      col.check(sql`misdelivery_reason in ('wrong_recipient', 'wrong_file')`),
    )
    // Only on one marked later: a recall has a note of its own.
    .addColumn("misdelivery_note", "text")
    .execute();
  await sql`
    update transfers set
      misdelivery_at = history.at,
      misdelivery_by = history.author,
      misdelivery_reason = transfers.recall_reason
    from history
    where history.record_kind = 'transfer'
      and history.record_id = transfers.id
      and history.after ->> 'status' = 'recalled'
      and transfers.recall_reason in ('wrong_recipient', 'wrong_file')
      and transfers.available_at is not null
  `.execute(db);
  await db.schema
    .alterTable("transfers")
    .addCheckConstraint(
      "transfers_misdelivery_check",
      sql`num_nulls(misdelivery_at, misdelivery_by, misdelivery_reason) in (0, 3)
        and (misdelivery_at is null or available_at is not null)`,
    )
    .execute();

  // Each time a receiving side said that one isn't for them, and the answer.
  await db.schema
    .createTable("transfer_reports")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("transfer_id", "text", (col) =>
      col.notNull().references("transfers.id"),
    )
    // Who, as they were then.
    .addColumn("reported_by", "jsonb", (col) => col.notNull())
    .addColumn("reported_at", "timestamptz", (col) => col.notNull())
    .addColumn("note", "text")
    .addColumn("answer", "text", (col) =>
      col.check(sql`answer in ('right', 'mistake')`),
    )
    .addColumn("answered_by", "jsonb")
    .addColumn("answered_at", "timestamptz")
    // Only with `right`: a mistake's is on the Transfer.
    .addColumn("answer_note", "text")
    .addCheckConstraint(
      "transfer_reports_answered_check",
      sql`num_nulls(answer, answered_by, answered_at) in (0, 3)`,
    )
    .execute();
  await db.schema
    .createIndex("transfer_reports_transfer_id_idx")
    .on("transfer_reports")
    .columns(["transfer_id", "reported_at"])
    .execute();
  // One waits for an answer at a time.
  await db.schema
    .createIndex("transfer_reports_unanswered_idx")
    .unique()
    .on("transfer_reports")
    .column("transfer_id")
    .where(sql.ref("answer"), "is", null)
    .execute();

  // What each person who downloaded a Misdelivery has said of their copies.
  // Files only ever adds to it, so that what someone said stays beside
  // whatever they said later.
  await db.schema
    .createTable("transfer_copy_answers")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("transfer_id", "text", (col) =>
      col.notNull().references("transfers.id"),
    )
    .addColumn("at", "timestamptz", (col) => col.notNull())
    // Who, by their Auth0 id, with their name and email as they were.
    .addColumn("user_id", "text", (col) => col.notNull())
    .addColumn("user_name", "text", (col) => col.notNull())
    .addColumn("user_email", "text", (col) => col.notNull())
    // Whether they deleted their copies and passed none on, or can't say so.
    .addColumn("confirmed", "boolean", (col) => col.notNull())
    // Why they can't, for Administrators alone. Clearable, as it may name
    // someone, so nothing requires it here.
    .addColumn("note", "text")
    .execute();
  await db.schema
    .createIndex("transfer_copy_answers_transfer_id_idx")
    .on("transfer_copy_answers")
    .columns(["transfer_id", "user_id"])
    .execute();

  // What To do asks for: the few that are either.
  await db.schema
    .createIndex("transfers_mistakes_idx")
    .on("transfers")
    .column("id")
    .where(sql<boolean>`reported_at is not null or misdelivery_at is not null`)
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("transfer_copy_answers").execute();
  await db.schema.dropTable("transfer_reports").execute();
  await db.schema.dropIndex("transfers_mistakes_idx").execute();
  await db.schema
    .alterTable("transfers")
    .dropConstraint("transfers_misdelivery_check")
    .execute();
  await db.schema
    .alterTable("transfers")
    .dropColumn("misdelivery_note")
    .dropColumn("misdelivery_reason")
    .dropColumn("misdelivery_by")
    .dropColumn("misdelivery_at")
    .dropColumn("reported_at")
    .execute();
}
