import { type Kysely, sql } from "kysely";

/**
 * Replaces the checks that a Tier part's pro-rated cap is a cap at all, each
 * within the Policy's own where `within`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const proRatedCapsAre = (db: Kysely<any>, within: boolean) =>
  sql`
    alter table carry_over_tier_parts
      drop constraint carry_over_tier_parts_check,
      add constraint carry_over_tier_parts_check
        check (pro_rated_cap >= 0
          and pro_rated_cap * 2 = trunc(pro_rated_cap * 2)
          ${sql.raw(within ? "and pro_rated_cap <= cap" : "")}),
      drop constraint carry_over_tier_parts_check1,
      add constraint carry_over_tier_parts_check1
        check (pro_rated_cap_minutes >= 0
          ${sql.raw(within ? "and pro_rated_cap_minutes <= cap_minutes" : "")})
  `.execute(db);

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Whether a Type counted per Leave year scales its Allowance up for more
  // than full-time: null leaves it to the layer above, off where none says.
  // Existing rows, and inserts by the server a deploy behind, keep today's
  // behaviour (ADR 0012). No check ties it to pro-rating: that server,
  // writing over a row, leaves this column as it was, and it's ignored while
  // the Type isn't pro-rated.
  await db.schema
    .alterTable("policy_types")
    .addColumn("scales_up", "boolean")
    .execute();
  // And whether the Policy a Carry-over's year closed by did (ADR 0073).
  await db.schema
    .alterTable("carry_overs")
    .addColumn("scales_up", "boolean", (col) => col.notNull().defaultTo(false))
    .execute();
  // Whose caps then scale up with the Allowance (ADR 0088), past the
  // Policy's own.
  await proRatedCapsAre(db, false);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  // The server before stops each at the Policy's own, and what it carried.
  await sql`
    update carry_over_tier_parts
    set pro_rated_cap = cap, days = least(days, cap)
    where pro_rated_cap > cap
  `.execute(db);
  await sql`
    update carry_over_tier_parts
    set pro_rated_cap_minutes = cap_minutes,
      minutes = least(minutes, cap_minutes)
    where pro_rated_cap_minutes > cap_minutes
  `.execute(db);
  await proRatedCapsAre(db, true);
  await db.schema.alterTable("carry_overs").dropColumn("scales_up").execute();
  await db.schema.alterTable("policy_types").dropColumn("scales_up").execute();
}
