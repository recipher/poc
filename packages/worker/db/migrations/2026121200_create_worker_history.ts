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
  // Every Change to a record Worker owns, its History (ADR 0017), written in
  // the write's own transaction. Expand only (ADR 0012): the old server never
  // reads it, and its writes in that window go unrecorded. The role step
  // lets `worker_app` insert and select, never update or delete.
  await db.schema
    .createTable("history")
    // The Change's own id, a ULID.
    .addColumn("id", "text", (col) =>
      col.primaryKey().check(sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`),
    )
    // The kind of record (`worker`) and its id.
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

  // Each Worker there already starts its History with one Change by System,
  // at its current version, holding its fields as the App's Changes key
  // them. Its id is a ULID made here: the time in ms, then 80 random bits,
  // in Crockford's base 32.
  await sql`
    with started as (
      select
        workers.*,
        B'00'
          || substring((floor(extract(epoch from now()) * 1000)::bigint)::bit(64) from 17 for 48)
          || ('x' || encode(substring(uuid_send(gen_random_uuid()) from 1 for 10), 'hex'))::bit(80)
          as bits
      from workers
    )
    insert into history (id, record_kind, record_id, version, kind, author, before, after)
    select
      (
        select string_agg(
          substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', substring(bits from i * 5 + 1 for 5)::int + 1, 1),
          '' order by i
        )
        from generate_series(0, 25) as i
      ),
      'worker',
      id,
      version,
      'started',
      jsonb_build_object('id', 'system', 'name', 'System', 'email', ''),
      null,
      jsonb_build_object(
        'name', name,
        'role', role,
        'status', status,
        'location', location,
        'country', country,
        'email', email,
        'startDate', to_char(start_date, 'YYYY-MM-DD'),
        'accountId', account_id,
        'archived', archived
      )
    from started
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("history").execute();
}
