import { sql, type Kysely } from "kysely";

/** Holds the `id`, `name` and `email` strings an Author has. */
const isAuthor = (column: string) =>
  sql.raw(
    `coalesce(${["id", "name", "email"]
      .map((key) => `jsonb_typeof(${column} -> '${key}') = 'string'`)
      .join(" and ")}, false)`,
  );

/** A ULID, as every id is. */
const isUlid = sql`id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Generation: one run of generating a Pay group's Schedules, from the
  // Pay period whose first day is `from_first_day` to the one whose first
  // day is `to_first_day`, and what it did to each period in `outcomes`,
  // by first day: `drafted`, `unchanged` (matches its Live Schedule),
  // `kept` (matches its Draft) or `skipped`, with its reasons (#545). It
  // never changes: a Draft moved on to a later Generation doesn't change
  // what an earlier one says it did.
  await db.schema
    .createTable("generations")
    .addColumn("id", "text", (col) => col.primaryKey().check(isUlid))
    .addColumn("pay_group_id", "text", (col) =>
      col.notNull().references("pay_groups.id"),
    )
    .addColumn("from_first_day", "date", (col) => col.notNull())
    .addColumn("to_first_day", "date", (col) => col.notNull())
    .addColumn("made_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("made_by", "jsonb", (col) =>
      col.notNull().check(isAuthor("made_by")),
    )
    .addColumn("outcomes", "jsonb", (col) =>
      col.notNull().check(sql`jsonb_typeof(outcomes) = 'array'`),
    )
    .addCheckConstraint(
      "generations_range_check",
      sql`to_first_day >= from_first_day`,
    )
    .execute();
  await sql`create index generations_pay_group_id_idx on generations (pay_group_id, made_at)`.execute(
    db,
  );
  await sql`
    create trigger generations_never_change
    before update or delete on generations
    for each row execute function never_change()
  `.execute(db);

  // A Schedule: one Pay group's dates for one Pay period, a Draft, Live or
  // Superseded (ADR 0057), and what it was built from (ADR 0059): its
  // Milestone set version, and copies of the Pay date structure (its Pay
  // frequency, Period start and rule), the Parties its Milestones keep,
  // with their Country and Region, and the Working week of each of their
  // Countries. A Draft has no number and isn't approved; Live and
  // Superseded ones are numbered from 1 within their period on approval.
  await db.schema
    .createTable("schedules")
    .addColumn("id", "text", (col) => col.primaryKey().check(isUlid))
    .addColumn("pay_group_id", "text", (col) =>
      col.notNull().references("pay_groups.id"),
    )
    .addColumn("period_first_day", "date", (col) => col.notNull())
    .addColumn("period_last_day", "date", (col) => col.notNull())
    .addColumn("state", "text", (col) => col.notNull())
    .addColumn("number", "integer")
    .addColumn("generation_id", "text", (col) =>
      col.notNull().references("generations.id"),
    )
    .addColumn("milestone_set_version_id", "text", (col) =>
      col.notNull().references("milestone_set_versions.id"),
    )
    .addColumn("approved_at", "timestamptz")
    .addColumn("approved_by", "jsonb", (col) =>
      col.check(sql`approved_by is null or ${isAuthor("approved_by")}`),
    )
    .addColumn("structure", "jsonb", (col) =>
      col.notNull().check(sql`jsonb_typeof(structure) = 'object'`),
    )
    .addColumn("parties", "jsonb", (col) =>
      col.notNull().check(sql`jsonb_typeof(parties) = 'object'`),
    )
    .addColumn("working_weeks", "jsonb", (col) =>
      col.notNull().check(sql`jsonb_typeof(working_weeks) = 'array'`),
    )
    .addCheckConstraint(
      "schedules_state_check",
      sql`state in ('draft', 'live', 'superseded')`,
    )
    // Numbered and approved exactly when it isn't a Draft.
    .addCheckConstraint(
      "schedules_approval_check",
      sql`(state = 'draft') = (number is null) and (state = 'draft') = (approved_at is null) and (state = 'draft') = (approved_by is null)`,
    )
    .addCheckConstraint("schedules_number_check", sql`number >= 1`)
    .addCheckConstraint(
      "schedules_period_check",
      sql`period_last_day >= period_first_day`,
    )
    .addUniqueConstraint("schedules_number_key", [
      "pay_group_id",
      "period_first_day",
      "number",
    ])
    .execute();
  // One Draft and one Live Schedule at most for each Pay group and Pay
  // period; the Draft's also serves a Pay group's range lookups.
  await sql`create unique index schedules_draft_key on schedules (pay_group_id, period_first_day) where state = 'draft'`.execute(
    db,
  );
  await sql`create unique index schedules_live_key on schedules (pay_group_id, period_first_day) where state = 'live'`.execute(
    db,
  );

  // A Schedule's dates, one per Milestone of its version, by its
  // `position` there, the Pay date's included: where its gap alone put it
  // and where it landed. `side` is the Milestone's, so a landed date is
  // never nearer the Pay date than its gap alone; the Pay date itself may
  // move either way. They go with their Draft, by cascade.
  await db.schema
    .createTable("schedule_dates")
    .addColumn("schedule_id", "text", (col) =>
      col.notNull().references("schedules.id").onDelete("cascade"),
    )
    .addColumn("position", "integer", (col) => col.notNull())
    .addColumn("side", "text", (col) => col.notNull())
    .addColumn("gap_alone", "date", (col) => col.notNull())
    .addColumn("landed", "date", (col) => col.notNull())
    .addPrimaryKeyConstraint("schedule_dates_pkey", ["schedule_id", "position"])
    .addCheckConstraint(
      "schedule_dates_side_check",
      sql`side in ('before', 'pay-date', 'after')`,
    )
    .addCheckConstraint(
      "schedule_dates_landed_check",
      sql`(side <> 'before' or landed <= gap_alone) and (side <> 'after' or landed >= gap_alone)`,
    )
    .execute();

  // In place of `never_change` on these two tables (ADR 0057), for anyone
  // but their owner: a Superseded Schedule never changes; a Live one may
  // change only its state, to Superseded; a Draft may only be approved
  // (its state, number, and approved at and by), moved to another
  // Generation, or deleted. Dates are never updated, and deleted only with
  // their Draft, which the cascade has already gone by the time it reaches
  // them.
  await sql`
    create function schedules_guard() returns trigger language plpgsql as $$
    declare
      kept constant text[] := array[
        'state', 'number', 'approved_at', 'approved_by', 'generation_id'
      ];
    begin
      if current_user = (
        select tableowner from pg_tables
        where schemaname = tg_table_schema and tablename = tg_table_name
      ) then
        return case tg_op when 'DELETE' then old else new end;
      end if;
      if tg_table_name = 'schedule_dates' then
        if tg_op = 'DELETE' and not exists (
          select 1 from schedules where id = old.schedule_id
        ) then
          return old;
        end if;
        raise exception 'permission denied: schedule_dates go only with their draft'
          using errcode = 'insufficient_privilege';
      end if;
      if tg_op = 'DELETE' then
        if old.state = 'draft' then
          return old;
        end if;
        raise exception 'permission denied: only a draft schedule may be deleted'
          using errcode = 'insufficient_privilege';
      end if;
      if old.state = 'live' and new.state = 'superseded'
        and to_jsonb(new) - 'state' = to_jsonb(old) - 'state' then
        return new;
      end if;
      if old.state = 'draft' and new.state in ('draft', 'live')
        and to_jsonb(new) - kept = to_jsonb(old) - kept then
        return new;
      end if;
      raise exception 'permission denied: a % schedule can''t change that way', old.state
        using errcode = 'insufficient_privilege';
    end
    $$
  `.execute(db);
  for (const table of ["schedules", "schedule_dates"]) {
    await sql`
      create trigger ${sql.id(`${table}_guard`)}
      before update or delete on ${sql.id(table)}
      for each row execute function schedules_guard()
    `.execute(db);
  }

  // Drafts are deleted, not kept (ADR 0057): an exception to `entities_app`
  // deleting only from its outbox, limited to Drafts by the trigger. The
  // role step never revokes it. The role step runs before the migrations,
  // so the role is there, but not where `npm run db:types` migrates a
  // database of its own, which has no roles.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'entities_app') then
        grant delete on schedules, schedule_dates to entities_app;
      end if;
    end $$
  `.execute(db);

  // A Schedule's History, record kind `schedule`, has Changes of its own
  // kinds: a Draft `generated`, `approved` or `discarded`.
  await sql`
    alter table history
      drop constraint history_kind_check,
      add constraint history_kind_check check (kind in (
        'added', 'edited', 'archived', 'restored', 'started',
        'generated', 'approved', 'discarded'
      ))
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`delete from history where kind in ('generated', 'approved', 'discarded')`.execute(
    db,
  );
  await sql`
    alter table history
      drop constraint history_kind_check,
      add constraint history_kind_check check (kind in (
        'added', 'edited', 'archived', 'restored', 'started'
      ))
  `.execute(db);
  await db.schema.dropTable("schedule_dates").execute();
  await db.schema.dropTable("schedules").execute();
  await sql`drop function schedules_guard()`.execute(db);
  await db.schema.dropTable("generations").execute();
}
