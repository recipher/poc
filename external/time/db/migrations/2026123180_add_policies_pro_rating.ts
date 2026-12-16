import { sql, type Kysely } from "kysely";

/** The carry sum, as `carry_overs_carry_sum_check` has always allowed. */
const carrySum = sql`case
  when left_over < 0 then case when deficit_carries then left_over else 0 end
  when cap is null then 0
  else least(left_over, cap)
end`;

/** The carry sum of what's left once the Protected days are filled. */
const carrySumAfterProtected = sql`case
  when left_over < 0 then case when deficit_carries then left_over else 0 end
  when cap is null then 0
  else least(left_over - protected_days, cap)
end`;

/** The carry sum in minutes, of a Carry-over in hours. */
const carrySumMinutes = sql`case
  when left_over_minutes < 0
    then case when deficit_carries then left_over_minutes else 0 end
  when cap_minutes is null then 0
  else least(left_over_minutes - protected_minutes, cap_minutes)
end`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What a Policy takes as full-time (ADR 0069), that a Working pattern is
  // measured against to pro-rate an Allowance: days a week, 1 to 7, and
  // hours a week in minutes, at most a whole day for each, set together or
  // both null to leave them to the layer above. Where no Policy sets them,
  // the Worker's Working week × Standard day. Expand only (ADR 0012): the
  // server a deploy behind never writes them.
  await db.schema
    .alterTable("policies")
    .addColumn("full_time_week_days", "integer", (col) =>
      col.check(sql`full_time_week_days between 1 and 7`),
    )
    .addColumn("full_time_week_minutes", "integer")
    .execute();
  await db.schema
    .alterTable("policies")
    .addCheckConstraint(
      "policies_full_time_week_check",
      sql`
        (full_time_week_days is null) = (full_time_week_minutes is null)
        and (full_time_week_minutes is null
          or full_time_week_minutes between 1 and full_time_week_days * 1440)
      `,
    )
    .execute();

  // Whether a Type that counts per Leave year is pro-rated by a Worker's
  // Working patterns, or null to leave it to the layer above, pro-rating
  // where none says. True on the Default. The server a deploy behind
  // writes null, which reads as the layer above's.
  await db.schema
    .alterTable("policy_types")
    .addColumn("pro_rate", "boolean")
    .execute();
  await sql`
    update policy_types set pro_rate = true
    from policies
    where policies.id = policy_types.policy_id
      and policies.country is null
      and policy_types.counts
  `.execute(db);

  // A Carry-over stores its rule's cap whole, as it stores its Allowance,
  // and its days carried are capped at it pro-rated by the ratio Working
  // patterns gave the ended year's Allowance: from nothing up to the carry
  // sum. Expand only: the check allows more than it did.
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_carry_sum_check")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_carry_sum_check",
      sql`days = 0 or days = ${carrySum} or days = ${carrySumAfterProtected}
        or (left_over > 0 and cap is not null and days > 0
          and days <= least(left_over - protected_days, cap))`,
    )
    .execute();
  // And so for a Carry-over in hours.
  await sql`alter table carry_overs
    drop constraint carry_overs_carry_sum_minutes_check,
    add constraint carry_overs_carry_sum_minutes_check check (minutes = 0
      or minutes = ${carrySumMinutes}
      or (left_over_minutes > 0 and cap_minutes is not null and minutes > 0
        and minutes <= least(left_over_minutes - protected_minutes,
          cap_minutes)))`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`alter table carry_overs
    drop constraint carry_overs_carry_sum_minutes_check,
    add constraint carry_overs_carry_sum_minutes_check
      check (minutes = 0 or minutes = ${carrySumMinutes})`.execute(db);
  await db.schema
    .alterTable("carry_overs")
    .dropConstraint("carry_overs_carry_sum_check")
    .execute();
  await db.schema
    .alterTable("carry_overs")
    .addCheckConstraint(
      "carry_overs_carry_sum_check",
      sql`days = 0 or days = ${carrySum} or days = ${carrySumAfterProtected}`,
    )
    .execute();
  await db.schema.alterTable("policy_types").dropColumn("pro_rate").execute();
  await db.schema
    .alterTable("policies")
    .dropConstraint("policies_full_time_week_check")
    .execute();
  await db.schema
    .alterTable("policies")
    .dropColumn("full_time_week_days")
    .dropColumn("full_time_week_minutes")
    .execute();
}
