import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // What a Policy makes its Workers' Holidays (ADR 0078): null to leave
  // them to the layer above, `fixed`, or `floating` into the Type
  // `holidays_type_id` names, which only Floating names. The Default may
  // leave them unset, meaning Fixed. Expand only (ADR 0012): nullable, with
  // no backfill, so the server a deploy behind, which never writes them,
  // leaves every Policy's unset.
  await db.schema
    .alterTable("policies")
    .addColumn("holidays", "text", (col) =>
      col.check(sql`holidays in ('fixed', 'floating')`),
    )
    .addColumn("holidays_type_id", "text", (col) => col.references("types.id"))
    .execute();
  await db.schema
    .alterTable("policies")
    .addCheckConstraint(
      "policies_holidays_type_check",
      sql`(holidays is not distinct from 'floating') = (holidays_type_id is not null)`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("policies")
    .dropConstraint("policies_holidays_type_check")
    .execute();
  await db.schema
    .alterTable("policies")
    .dropColumn("holidays")
    .dropColumn("holidays_type_id")
    .execute();
}
