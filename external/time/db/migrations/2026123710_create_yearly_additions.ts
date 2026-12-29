import { sql, type Kysely } from "kysely";

const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

/** A ULID's shape, Crockford's base 32. */
const ulid = sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Yearly addition (ADR 0124): an amount added to a Worker's Allowance of a
  // Type every Leave year, in the unit and Day count the Type had when it was
  // made, while they're in its Country. Its years are the first days of the
  // first and last Leave years it was made for, so it follows them if they
  // move, as an Adjustment does; `no_end` says outright that it has no last.
  // `worker_id` is a Worker's id in Worker, with no foreign key to Time's
  // Copy. Expand only (ADR 0012): a new table the old server never reads.
  await db.schema
    .createTable("yearly_additions")
    .addColumn("id", "text", (col) => col.primaryKey().check(ulid))
    .addColumn("worker_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull().references("types.id"))
    .addColumn("country", "text", (col) =>
      col.notNull().check(sql`country ~ '^[A-Z]{2}$'`),
    )
    .addColumn("unit", "text", (col) => col.notNull())
    .addColumn("day_count", "text", (col) =>
      col.check(
        sql`day_count in ('exceptHolidays', 'exceptHolidaysAndRestDay')`,
      ),
    )
    .addColumn("rest_day", "smallint", (col) =>
      col.check(sql`rest_day between 1 and 7`),
    )
    .addColumn("days", sql`numeric(4, 1)`, (col) =>
      col.check(sql`days > 0 and days * 2 = trunc(days * 2)`),
    )
    .addColumn("minutes", "integer", (col) => col.check(sql`minutes > 0`))
    .addColumn("first_year_start", "date", (col) => col.notNull())
    .addColumn("last_year_start", "date")
    .addColumn("no_end", "boolean", (col) => col.notNull())
    .addColumn("reason", "text", (col) =>
      col.notNull().check(sql`btrim(reason) <> ''`),
    )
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
    .addCheckConstraint(
      "yearly_additions_amount_check",
      sql`
        case unit
          when 'days' then days is not null and minutes is null
          when 'calendarDays'
            then days is not null and days = trunc(days) and minutes is null
          when 'hours' then days is null and minutes is not null
          else false
        end
      `,
    )
    .addCheckConstraint(
      "yearly_additions_day_count_unit_check",
      sql`
        (day_count is null or unit = 'calendarDays')
        and (day_count is not distinct from 'exceptHolidaysAndRestDay')
          = (rest_day is not null)
      `,
    )
    .addCheckConstraint(
      "yearly_additions_end_check",
      sql`
        no_end = (last_year_start is null)
        and (last_year_start >= first_year_start) is not false
      `,
    )
    .execute();
  await sql`create index yearly_additions_worker_id_idx on yearly_additions (worker_id, type_id)`.execute(
    db,
  );
  await sql`
    create function yearly_additions_whose_kept() returns trigger language plpgsql as $$
    begin
      if new.worker_id is distinct from old.worker_id
        or new.type_id is distinct from old.type_id
        or new.country is distinct from old.country then
        raise exception 'a Yearly addition''s Worker, Type and Country never change'
          using errcode = 'restrict_violation';
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger yearly_additions_whose_kept before update on yearly_additions
    for each row execute function yearly_additions_whose_kept()
  `.execute(db);

  // Those a Carry-over's Leave year closed with, in the Carry-over's unit: a
  // copy, not a reference, as one may change or go after the year is fixed. No
  // rows for one made before this, or by the server a deploy behind (ADR 0012).
  await db.schema
    .createTable("carry_over_yearly_additions")
    .addColumn("carry_over_id", "text", (col) =>
      col.notNull().references("carry_overs.id").onDelete("cascade"),
    )
    .addColumn("yearly_addition_id", "text", (col) => col.notNull())
    .addColumn("days", sql`numeric(4, 1)`, (col) =>
      col.check(sql`days > 0 and days * 2 = trunc(days * 2)`),
    )
    .addColumn("minutes", "integer", (col) => col.check(sql`minutes > 0`))
    .addColumn("reason", "text", (col) => col.notNull())
    .addPrimaryKeyConstraint("carry_over_yearly_additions_pkey", [
      "carry_over_id",
      "yearly_addition_id",
    ])
    .addCheckConstraint(
      "carry_over_yearly_additions_amount_check",
      sql`(days is null) <> (minutes is null)`,
    )
    .execute();
  // Never changed, as a Carry-over's Steps aren't, and removed only with it.
  await sql`
    create function carry_over_yearly_additions_insert_only() returns trigger language plpgsql as $$
    begin
      raise exception 'a Carry-over''s Yearly additions are never changed'
        using errcode = 'restrict_violation';
    end
    $$
  `.execute(db);
  await sql`
    create trigger carry_over_yearly_additions_insert_only before update on carry_over_yearly_additions
    for each row execute function carry_over_yearly_additions_insert_only()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("carry_over_yearly_additions").execute();
  await sql`drop function carry_over_yearly_additions_insert_only()`.execute(
    db,
  );
  await db.schema.dropTable("yearly_additions").execute();
  await sql`drop function yearly_additions_whose_kept()`.execute(db);
}
