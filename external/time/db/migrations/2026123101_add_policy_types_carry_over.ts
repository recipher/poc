import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type's carry-over rule, three more of its settings in a Policy: the
  // most days that carry over, in whole and half days from 0.5, null for
  // none; for how many months into the next Leave year, 1 to 11, null for
  // good, only with a cap; and whether a deficit carries over. Only a Type
  // that counts has a rule. Expand only (ADR 0012), with no backfill: the
  // server a deploy behind writes rows without them, which read as
  // carrying nothing and writing a deficit off.
  await db.schema
    .alterTable("policy_types")
    .addColumn("carry_over_cap", sql`numeric(4, 1)`, (col) =>
      col.check(
        sql`carry_over_cap >= 0.5 and carry_over_cap * 2 = trunc(carry_over_cap * 2)`,
      ),
    )
    .addColumn("carry_over_expiry_months", "smallint", (col) =>
      col.check(sql`carry_over_expiry_months between 1 and 11`),
    )
    .addColumn("carry_over_deficit", "boolean", (col) =>
      col.notNull().defaultTo(false),
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_carry_over_check",
      sql`
        (counts or (carry_over_cap is null
          and carry_over_expiry_months is null and not carry_over_deficit))
        and (carry_over_expiry_months is null or carry_over_cap is not null)
      `,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_carry_over_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("carry_over_cap")
    .dropColumn("carry_over_expiry_months")
    .dropColumn("carry_over_deficit")
    .execute();
}
