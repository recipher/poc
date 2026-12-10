import type { Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Pay group's own Milestone set, if it names one. None means it follows
  // its Pay frequency and kind's default, whichever that is now, so it
  // stays nullable for good, and existing Pay groups follow theirs.
  await db.schema
    .alterTable("pay_groups")
    .addColumn("milestone_set_id", "text", (col) =>
      col.references("milestone_sets.id"),
    )
    .execute();

  // The Pay groups that name a Milestone set, for its Used by tab.
  await db.schema
    .createIndex("pay_groups_milestone_set_id_idx")
    .on("pay_groups")
    .column("milestone_set_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("pay_groups")
    .dropColumn("milestone_set_id")
    .execute();
}
