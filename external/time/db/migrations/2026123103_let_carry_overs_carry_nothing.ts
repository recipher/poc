import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Worker no longer employed on a Carry-over's anchor day carries
  // nothing, whatever was left (ADR 0073), so the days carried are the
  // carry sum of what was left or nothing at all. Expand only (ADR 0012):
  // it allows more, so every row the old server writes still passes.
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_carry_sum_check")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_carry_sum_check",
      sql`days = 0 or days = case
        when left_over < 0 then case when deficit_carries then left_over else 0 end
        when cap is null then 0
        else least(left_over, cap)
      end`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_carry_sum_check")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_carry_sum_check",
      sql`days = case
        when left_over < 0 then case when deficit_carries then left_over else 0 end
        when cap is null then 0
        else least(left_over, cap)
      end`,
    )
    .execute();
}
