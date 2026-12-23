import { sql, type Kysely } from "kysely";
import type { Migration } from "kysely/migration";

/** Holds the `id`, `name` and `email` strings an Author has. */
const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

/**
 * History's migration (ADR 0018, ADR 0027): creates the App's `history`
 * table, as Worker's `2026121200_create_worker_history` and Account's
 * `2026121300_create_account_history` did, for an App to put in its own
 * migrations under its own name:
 *
 * ```ts
 * "2027010100_create_holidays_history": historyMigration,
 * ```
 *
 * It's frozen like any applied migration: never change it. A change to
 * History's shape is a new, expand-only migration beside it (ADR 0012).
 *
 * It starts no record's History: an App whose records exist before it
 * gives each a `started` Change by System in a migration of its own, as
 * Worker's and Account's did.
 */
export const historyMigration: Migration = {
  // Migrations are frozen in time: they use `Kysely<any>`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async up(db: Kysely<any>): Promise<void> {
    // Expand only (ADR 0012). `@poc/db`'s role step lets `<app>_app` insert
    // and select, never update or delete.
    await db.schema
      .createTable("history")
      // The Change's own id, a ULID.
      .addColumn("id", "text", (col) =>
        col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
      )
      // The kind of record, the App's own name for it, and its id.
      .addColumn("record_kind", "text", (col) => col.notNull())
      .addColumn("record_id", "text", (col) => col.notNull())
      // The record's `version` after the write.
      .addColumn("version", "integer", (col) => col.notNull())
      .addColumn("kind", "text", (col) =>
        col
          .notNull()
          .check(
            sql`kind in ('added', 'edited', 'archived', 'restored', 'started')`,
          ),
      )
      .addColumn("author", "jsonb", (col) =>
        col.notNull().check(isAuthor("author")),
      )
      // The write's transaction's time, as the record's `updated_at`.
      .addColumn("at", "timestamptz", (col) =>
        col.notNull().defaultTo(sql`now()`),
      )
      // Only the fields the write changed: no `before` for `added` and
      // `started`, whose `after` holds every field.
      .addColumn("before", "jsonb")
      .addColumn("after", "jsonb", (col) => col.notNull())
      // One Change per version of a record, and a record's History read
      // newest first from the index.
      .addUniqueConstraint("history_record_version_key", [
        "record_kind",
        "record_id",
        "version",
      ])
      .execute();
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async down(db: Kysely<any>): Promise<void> {
    await db.schema.dropTable("history").execute();
  },
};

/**
 * History's second migration: adds `reason`, why a Change was made when the
 * Author alone doesn't say, such as an Email change by System (ADR 0031).
 * `null` for every Change before it and most after. For an App's own
 * migrations list, after `historyMigration`:
 *
 * ```ts
 * "2027010200_add_holidays_history_reason": historyReasonMigration,
 * ```
 *
 * Expand only (ADR 0012): a server a deploy behind neither writes nor reads
 * it. Frozen like any applied migration.
 */
export const historyReasonMigration: Migration = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async up(db: Kysely<any>): Promise<void> {
    await db.schema.alterTable("history").addColumn("reason", "text").execute();
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async down(db: Kysely<any>): Promise<void> {
    await db.schema.alterTable("history").dropColumn("reason").execute();
  },
};

/**
 * History's third migration: lets a Change be `removed`, to a record a
 * write took out but kept, such as a Milestone a later Schedule version
 * drops from Track's Pay run. For an App's own migrations list, after
 * `historyReasonMigration`, only if it adds `removed` Changes:
 *
 * ```ts
 * "2027010300_add_holidays_history_removed_kind": historyRemovedKindMigration,
 * ```
 *
 * Expand only (ADR 0012): it widens the check on `kind`, so every Change a
 * server a deploy behind writes still passes. Frozen like any applied
 * migration.
 */
export const historyRemovedKindMigration: Migration = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async up(db: Kysely<any>): Promise<void> {
    await sql`alter table history
      drop constraint history_kind_check,
      add constraint history_kind_check
        check (kind in ('added', 'edited', 'archived', 'restored', 'removed', 'started'))`.execute(
      db,
    );
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async down(db: Kysely<any>): Promise<void> {
    await sql`alter table history
      drop constraint history_kind_check,
      add constraint history_kind_check
        check (kind in ('added', 'edited', 'archived', 'restored', 'started'))`.execute(
      db,
    );
  },
};
