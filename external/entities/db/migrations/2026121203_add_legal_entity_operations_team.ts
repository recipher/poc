import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The Operations team that operates the Legal Entity, which all its Pay
  // groups follow. Nullable, and it stays so: expand only (ADR 0012), and
  // the Legal Entities already here have no team, nor is one backfilled.
  // The App requires one on every Add and Edit, so an existing Legal Entity
  // gets one the next time it's edited, and the server a deploy behind,
  // which doesn't know the column, still writes without it.
  await db.schema
    .alterTable("legal_entities")
    .addColumn("operations_team_id", "text", (col) =>
      col.references("operations_teams.id"),
    )
    .execute();

  // An Operations team's Legal Entities, for its Used by tab and Archive.
  await db.schema
    .createIndex("legal_entities_operations_team_id_idx")
    .on("legal_entities")
    .column("operations_team_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("legal_entities")
    .dropColumn("operations_team_id")
    .execute();
}
