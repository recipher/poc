import { sql, type Kysely } from "kysely";

/**
 * A Payroll provider's Overseas basis (ADR 0118), none while its kind is
 * null: it has at most one. Expand only (ADR 0012): the old server neither
 * reads nor writes these.
 */
const columns = [
  "overseas_basis_kind",
  "overseas_basis_reference",
  "overseas_basis_note",
  "overseas_basis_country",
  "overseas_basis_review_date",
  "overseas_basis_reminded_days",
] as const;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("payroll_providers")
    .addColumn("overseas_basis_kind", "text", (col) =>
      col.check(
        sql`overseas_basis_kind in ('adequacy', 'idta', 'scc-uk-addendum', 'other')`,
      ),
    )
    .addColumn("overseas_basis_reference", "text")
    .addColumn("overseas_basis_note", "text")
    // The Country it was judged for. One that's no longer the provider's, as
    // a server a deploy behind can leave it, counts as no basis.
    .addColumn("overseas_basis_country", "text")
    // The last day, in the UK, it's in force.
    .addColumn("overseas_basis_review_date", "date")
    // How many days ahead the last reminder of its review was for: 30, then
    // 7, or null for none yet, so each goes once.
    .addColumn("overseas_basis_reminded_days", "integer")
    .execute();
  await sql`
    alter table payroll_providers
    add constraint payroll_providers_overseas_basis_check check (
      case when overseas_basis_kind is null
        then num_nonnulls(
          overseas_basis_reference, overseas_basis_note,
          overseas_basis_country, overseas_basis_review_date,
          overseas_basis_reminded_days
        ) = 0
        else overseas_basis_country is not null
          and overseas_basis_country <> 'GB'
          and overseas_basis_review_date is not null
          and (overseas_basis_kind = 'adequacy'
            or overseas_basis_reference is not null)
          and (overseas_basis_kind <> 'other'
            or overseas_basis_note is not null)
      end
    )`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    alter table payroll_providers
    drop constraint payroll_providers_overseas_basis_check`.execute(db);
  for (const column of columns) {
    await db.schema
      .alterTable("payroll_providers")
      .dropColumn(column)
      .execute();
  }
}
