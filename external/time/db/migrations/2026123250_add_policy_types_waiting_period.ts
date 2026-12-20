import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // All null leaves the Waiting period to the layer above, none where none
  // sets it; a length of 0 is none over the layer above. Existing rows and
  // inserts by the server a deploy behind keep today's behaviour (ADR 0012).
  await db.schema
    .alterTable("policy_types")
    .addColumn("waiting_period_length", "integer")
    .addColumn("waiting_period_unit", "text", (col) =>
      col.check(sql`waiting_period_unit in ('months', 'weeks', 'days')`),
    )
    .addColumn("waiting_period_variant", "text", (col) =>
      col.check(
        sql`waiting_period_variant in ('nothingUntilEnd', 'creditedAtEnd')`,
      ),
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_waiting_period_check",
      sql`(waiting_period_length is null
          and waiting_period_unit is null
          and waiting_period_variant is null)
        or (waiting_period_length = 0
          and waiting_period_unit is null
          and waiting_period_variant is null)
        or (waiting_period_length > 0
          and waiting_period_unit is not null
          and waiting_period_variant is not null)`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_waiting_period_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("waiting_period_length")
    .dropColumn("waiting_period_unit")
    .dropColumn("waiting_period_variant")
    .execute();
}
