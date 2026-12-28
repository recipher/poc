import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The template a Policy was adopted from and which version of it (ADR
  // 0120): its Country's code, or a Region's, as ISO 3166 has them. Both
  // null for one that wasn't, as every Policy there is wasn't, and as the
  // server a deploy behind adds them (ADR 0012).
  await db.schema
    .alterTable("policies")
    .addColumn("template_code", "text", (col) =>
      col.check(sql`template_code ~ '^[A-Z]{2}(-[A-Z0-9]{1,3})?$'`),
    )
    .addColumn("template_version", "integer", (col) =>
      col.check(sql`template_version >= 1`),
    )
    .execute();
  await db.schema
    .alterTable("policies")
    .addCheckConstraint(
      "policies_template_check",
      sql`(template_code is null) = (template_version is null)`,
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("policies")
    .dropConstraint("policies_template_check")
    .execute();
  await db.schema
    .alterTable("policies")
    .dropColumn("template_code")
    .dropColumn("template_version")
    .execute();
}
