import { sql, type Kysely } from "kysely";

/** Holds the `id`, `name` and `email` strings an Author has. */
const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a new table, which the server a deploy behind
  // never reads. A Pay group's Off-cycles (ADR 0089): each a named one-off,
  // with the Pay date an Administrator picked, as picked, before any move,
  // and its own Milestone set, none following the Off-cycle pool's
  // default of the Pay group's kind. Archived, never deleted: the App has
  // no delete grant on it.
  await db.schema
    .createTable("off_cycles")
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    .addColumn("pay_group_id", "text", (col) =>
      col.notNull().references("pay_groups.id"),
    )
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("pay_date", "date", (col) => col.notNull())
    .addColumn("milestone_set_id", "text", (col) =>
      col.references("milestone_sets.id"),
    )
    .addColumn("archived", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("version", "integer", (col) => col.notNull().defaultTo(1))
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("created_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("created_by")),
    )
    .addColumn("updated_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updated_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("updated_by")),
    )
    // What a Schedule's or Generation's composite foreign key names, so
    // its Off-cycle is always one of its own Pay group's.
    .addUniqueConstraint("off_cycles_id_pay_group_id_key", [
      "id",
      "pay_group_id",
    ])
    .execute();

  // A name is unique within its Pay group, ignoring case, Archived ones
  // included. The App checks it against the Pay group's Supplementary
  // cycles too, under the Pay group's lock. It leads with the Pay group,
  // so it also finds a Pay group's Off-cycles.
  await sql`create unique index off_cycles_name_key on off_cycles (pay_group_id, lower(name))`.execute(
    db,
  );
  // The Off-cycles that name a Milestone set, for its Used by tab.
  await db.schema
    .createIndex("off_cycles_milestone_set_id_idx")
    .on("off_cycles")
    .column("milestone_set_id")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("off_cycles").execute();
}
