import { sql, type Kysely } from "kysely";

/** Its amounts in hours: the minutes columns, and no day columns. */
const amountsInHours = sql`allowance is null and arrival_allowance is null
  and arrival_allowance_several is null
  and (arrival_allowance_minutes is not null
    or arrival_allowance_several_minutes is null)`;

/** Its amounts in days or weeks: no minutes columns. */
const amountsInDays = sql`allowance_minutes is null
  and arrival_allowance_minutes is null
  and arrival_allowance_several_minutes is null`;

/** What a row in each unit holds, only one `mayBeInWeeks` in weeks. */
const unitAmounts = (mayBeInWeeks: string) => sql`
  (unit is distinct from 'weeks' or ${sql.raw(mayBeInWeeks)})
  and case
    when unit = 'hours' then ${amountsInHours}
    when unit is null then (${amountsInHours}) or (${amountsInDays})
    else ${amountsInDays}
  end
`;

const inWeeksBefore =
  "window_opens_weeks is not null or occasion_gives is not null";

/** What a row in calendar days is: counted `perOccasion`, in whole ones. */
const calendarDays = (perOccasion: string) => sql`
  unit is distinct from 'calendarDays' or ((${sql.raw(perOccasion)})
    and not pro_rate
    and (occasion_allowance = trunc(occasion_allowance)) is not false)
`;

/** Replaces `policy_types`' check named `name` with `check`. */
async function replaceCheck(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: Kysely<any>,
  name: string,
  check: ReturnType<typeof unitAmounts>,
) {
  await db.schema.alterTable("policy_types").dropConstraint(name).execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(name, check)
    .execute();
}

/**
 * Clears a `policy_types` row's per-Occasion columns when an older server
 * writes it, as 2026123380 and 2026123410 say, and does `also`.
 */
const clearsOnReplace = (also: string) => sql`
  create or replace function policy_types_occasion_replaced() returns trigger
  language plpgsql as $$
  begin
    if new.occasion_gives is not null
      and (new.withdrawn or new.counts or new.window_opens_weeks is not null
        or new.pro_rate is null) then
      new.occasion_gives := null;
      new.occasion_allowance := null;
      new.occasion_allowance_minutes := null;
      new.occasion_deadline_by := null;
      new.occasion_deadline_count := null;
      new.occasion_deadline_unit := null;
      new.occasion_most_blocks := null;
    end if;
    ${sql.raw(also)}
    return new;
  end
  $$
`;

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type's Cases in a Policy (ADR 0103), instead of the one amount its
  // `policy_types` row holds: each in its place in the list, from 0, its
  // name, and what it gives for one Occasion, as those columns say it: its
  // Allowance in the Type's unit, both columns null for no fixed amount,
  // its Deadline and its most Blocks. Deleted with their `policy_types`
  // row, by cascade. The unit is beside them for the checks alone.
  //
  // Expand only (ADR 0012). The row itself says `occasion_by_case`, and
  // nothing in `occasion_gives`, so every older server, one that knows a
  // Type may count per Occasion too, reads it as a Type that doesn't
  // count: asking for leave there would make an Occasion with no Case.
  await db.schema
    .alterTable("policy_types")
    .addColumn("occasion_by_case", "boolean", (col) =>
      col.notNull().defaultTo(false),
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_occasion_by_case_check",
      sql`
        not occasion_by_case or (occasion_gives is null and not withdrawn
          and not counts and window_opens_weeks is null
          and rolling_runs is null
          and unit is not null and pro_rate is not null
          and (unit not in ('weeks', 'calendarDays') or not pro_rate))
      `,
    )
    .execute();
  await replaceCheck(
    db,
    "policy_types_unit_amounts_check",
    unitAmounts(`${inWeeksBefore} or occasion_by_case`),
  );
  await replaceCheck(
    db,
    "policy_types_calendar_days_check",
    calendarDays("occasion_gives is not null or occasion_by_case"),
  );
  // An older server's write replaces all of the Type's settings, so its
  // list no longer applies: told by what no server that knows Cases writes
  // with them.
  await clearsOnReplace(`
    if new.occasion_by_case
      and (new.withdrawn or new.counts or new.window_opens_weeks is not null
        or new.pro_rate is null or new.occasion_gives is not null
        or new.rolling_runs is not null) then
      new.occasion_by_case := false;
    end if;
  `).execute(db);

  await db.schema
    .createTable("policy_type_cases")
    .addColumn("policy_id", "text", (col) => col.notNull())
    .addColumn("type_id", "text", (col) => col.notNull())
    .addColumn("position", "smallint", (col) =>
      col.notNull().check(sql`position between 0 and 49`),
    )
    .addColumn("name", "text", (col) =>
      col.notNull().check(sql`btrim(name) <> '' and char_length(name) <= 80`),
    )
    .addColumn("unit", "text", (col) =>
      col
        .notNull()
        .check(sql`unit in ('days', 'hours', 'weeks', 'calendarDays')`),
    )
    .addColumn("allowance", sql`numeric(4, 1)`, (col) =>
      col.check(sql`allowance >= 0 and allowance * 2 = trunc(allowance * 2)`),
    )
    .addColumn("allowance_minutes", "integer", (col) =>
      col.check(sql`allowance_minutes >= 0`),
    )
    .addColumn("deadline_by", "text", (col) =>
      col.check(sql`deadline_by in ('start', 'finish')`),
    )
    .addColumn("deadline_count", "smallint", (col) =>
      col.check(sql`deadline_count >= 1`),
    )
    .addColumn("deadline_unit", "text", (col) =>
      col.check(sql`deadline_unit in ('weeks', 'months', 'years')`),
    )
    .addColumn("most_blocks", "smallint", (col) =>
      col.check(sql`most_blocks between 1 and 99`),
    )
    .addPrimaryKeyConstraint("policy_type_cases_pkey", [
      "policy_id",
      "type_id",
      "position",
    ])
    .addUniqueConstraint("policy_type_cases_name_key", [
      "policy_id",
      "type_id",
      "name",
    ])
    .addForeignKeyConstraint(
      "policy_type_cases_policy_type_fkey",
      ["policy_id", "type_id"],
      "policy_types",
      ["policy_id", "type_id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addCheckConstraint(
      "policy_type_cases_amount_check",
      sql`
        case when unit = 'hours' then allowance is null
          else allowance_minutes is null end
        and (unit not in ('weeks', 'calendarDays')
          or (allowance = trunc(allowance)) is not false)
      `,
    )
    .addCheckConstraint(
      "policy_type_cases_deadline_check",
      sql`
        (deadline_by is null) = (deadline_count is null)
        and (deadline_by is null) = (deadline_unit is null)
        and (deadline_count <= case deadline_unit
          when 'weeks' then 939 when 'months' then 216 else 18 end) is not false
      `,
    )
    .execute();
  // Replaced whole, deleting the old ones, as a Type's Scheduling rules
  // are. Only where the role is there, as there.
  await sql`
    do $$ begin
      if exists (select from pg_roles where rolname = 'time_app') then
        grant delete on policy_type_cases to time_app;
      end if;
    end $$
  `.execute(db);

  // The Case an Occasion was made for, by its name then, whatever becomes
  // of the list. Null where its Type gave one amount.
  await db.schema
    .alterTable("occasions")
    .addColumn("case_name", "text", (col) =>
      col.check(sql`btrim(case_name) <> '' and char_length(case_name) <= 80`),
    )
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable("occasions").dropColumn("case_name").execute();
  await db.schema.dropTable("policy_type_cases").execute();
  await clearsOnReplace("").execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_occasion_by_case_check")
    .execute();
  // As the server before reads one: it doesn't count, in no unit.
  await sql`
    update policy_types
    set occasion_by_case = false, pro_rate = null, unit = null
    where occasion_by_case
  `.execute(db);
  await replaceCheck(
    db,
    "policy_types_calendar_days_check",
    calendarDays("occasion_gives is not null"),
  );
  await replaceCheck(
    db,
    "policy_types_unit_amounts_check",
    unitAmounts(inWeeksBefore),
  );
  await db.schema
    .alterTable("policy_types")
    .dropColumn("occasion_by_case")
    .execute();
}
