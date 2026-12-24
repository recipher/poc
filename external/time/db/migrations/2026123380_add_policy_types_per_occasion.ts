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

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type counted per Occasion (ADR 0103): whether it gives an amount or
  // has no fixed one, null on any other row, and its Allowance for one
  // Occasion, whole weeks or whole and half days, or whole minutes in
  // hours. Its unit and whether it's pro-rated are in `unit` and
  // `pro_rate`, both required.
  //
  // Expand only (ADR 0012). Such a row also says it doesn't count, so the
  // server a deploy behind reads it safely, as a Type that doesn't.
  await db.schema
    .alterTable("policy_types")
    .addColumn("occasion_gives", "text", (col) =>
      col.check(sql`occasion_gives in ('amount', 'noFixedAmount')`),
    )
    .addColumn("occasion_allowance", sql`numeric(4, 1)`, (col) =>
      col.check(
        sql`occasion_allowance >= 0 and occasion_allowance * 2 = trunc(occasion_allowance * 2)`,
      ),
    )
    .addColumn("occasion_allowance_minutes", "integer", (col) =>
      col.check(sql`occasion_allowance_minutes >= 0`),
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_occasion_check",
      sql`
        (occasion_gives is null and occasion_allowance is null
          and occasion_allowance_minutes is null)
        or (occasion_gives is not null and not withdrawn and not counts
          and window_opens_weeks is null
          and unit is not null and pro_rate is not null
          and (occasion_gives = 'amount') = (occasion_allowance is not null
            or occasion_allowance_minutes is not null)
          and case when unit = 'hours' then occasion_allowance is null
            else occasion_allowance_minutes is null end
          and (unit <> 'weeks' or (not pro_rate
            and (occasion_allowance = trunc(occasion_allowance)) is not false)))
      `,
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_unit_amounts_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_unit_amounts_check",
      unitAmounts(
        "window_opens_weeks is not null or occasion_gives is not null",
      ),
    )
    .execute();

  // The server a deploy behind writes a whole set without these columns.
  // Its write replaces all of the Type's settings, so they're cleared. It's
  // told by what no server that knows them writes with them: a row that
  // counts, is withdrawn, is counted per Arrival, or, for a Type that
  // doesn't count, says nothing of pro-rating.
  await sql`
    create function policy_types_occasion_replaced() returns trigger
    language plpgsql as $$
    begin
      if new.occasion_gives is not null
        and (new.withdrawn or new.counts or new.window_opens_weeks is not null
          or new.pro_rate is null) then
        new.occasion_gives := null;
        new.occasion_allowance := null;
        new.occasion_allowance_minutes := null;
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger policy_types_occasion_replaced before update on policy_types
    for each row execute function policy_types_occasion_replaced()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger policy_types_occasion_replaced on policy_types`.execute(
    db,
  );
  await sql`drop function policy_types_occasion_replaced()`.execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_unit_amounts_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_occasion_check")
    .execute();
  // As the server before reads one: it doesn't count, in no unit of its
  // own where that was weeks, and isn't pro-rated.
  await sql`
    update policy_types
    set unit = case when unit = 'weeks' then null else unit end, pro_rate = null
    where occasion_gives is not null
  `.execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropColumn("occasion_gives")
    .dropColumn("occasion_allowance")
    .dropColumn("occasion_allowance_minutes")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_unit_amounts_check",
      unitAmounts("window_opens_weeks is not null"),
    )
    .execute();
}
