import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): what an Erase clears may now be null, and a
  // server a deploy behind, which can't Erase, still writes them all.
  await db.schema
    .alterTable("transfers")
    .alterColumn("title", (col) => col.dropNotNull())
    // Why it was Erased, for our staff alone (ADR 0113). Kept here and never
    // in History, as a recall's reason is.
    .addColumn("erase_reason", "text")
    // The status it had before, since what each side may know of an Erased
    // one goes by what it had been told.
    .addColumn("erased_from", "text", (col) =>
      col.check(
        sql`erased_from in ('checking', 'available', 'refused', 'recalled', 'expired')`,
      ),
    )
    .execute();
  await db.schema
    .alterTable("transfers")
    .addCheckConstraint(
      "transfers_title_check",
      sql`title is not null or status = 'erased'`,
    )
    .execute();
  await db.schema
    .alterTable("transfer_files")
    .alterColumn("name", (col) => col.dropNotNull())
    .execute();
  await db.schema
    .alterTable("transfer_files")
    .alterColumn("sha256", (col) => col.dropNotNull())
    .execute();
  await db.schema
    .alterTable("file_requests")
    .alterColumn("title", (col) => col.dropNotNull())
    .addColumn("erase_reason", "text")
    .execute();
  await db.schema
    .alterTable("file_requests")
    .addCheckConstraint(
      "file_requests_title_check",
      sql`title is not null or status <> 'open'`,
    )
    .execute();

  // Refusing one kept its message until now, though ADR 0113 has it go at
  // once. It was never in History.
  await db
    .updateTable("transfers")
    .set({ message: null })
    .where("status", "=", "refused")
    .where("message", "is not", null)
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // What was erased can't come back: it's empty instead.
  await db.schema
    .alterTable("file_requests")
    .dropConstraint("file_requests_title_check")
    .execute();
  await db
    .updateTable("file_requests")
    .set({ title: "" })
    .where("title", "is", null)
    .execute();
  await db.schema
    .alterTable("file_requests")
    .alterColumn("title", (col) => col.setNotNull())
    .dropColumn("erase_reason")
    .execute();
  for (const column of ["name", "sha256"]) {
    await db
      .updateTable("transfer_files")
      .set({ [column]: "" })
      .where(column, "is", null)
      .execute();
    await db.schema
      .alterTable("transfer_files")
      .alterColumn(column, (col) => col.setNotNull())
      .execute();
  }
  await db.schema
    .alterTable("transfers")
    .dropConstraint("transfers_title_check")
    .execute();
  await db
    .updateTable("transfers")
    .set({ title: "" })
    .where("title", "is", null)
    .execute();
  await db.schema
    .alterTable("transfers")
    .alterColumn("title", (col) => col.setNotNull())
    .dropColumn("erased_from")
    .dropColumn("erase_reason")
    .execute();
}
