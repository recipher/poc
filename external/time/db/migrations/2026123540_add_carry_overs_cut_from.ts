import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // For a Leave year cut down to start the day after the last closed one
  // (ADR 0106), the first and last days of the whole twelve months it was
  // cut from, which its share is worked out again from. Null for a whole
  // Leave year, as for one closed before this or by the server a deploy
  // behind (ADR 0012), which reads neither.
  await db.schema
    .alterTable("carry_overs")
    .addColumn("cut_from_first_day", "date")
    .addColumn("cut_from_last_day", "date")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_cut_from_check",
      sql`
        (cut_from_first_day is null) = (cut_from_last_day is null)
        and cut_from_first_day < year_first_day
        and cut_from_last_day >= year_last_day
      `,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_cut_from_check")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .dropColumn("cut_from_first_day")
    .dropColumn("cut_from_last_day")
    .execute();
}
