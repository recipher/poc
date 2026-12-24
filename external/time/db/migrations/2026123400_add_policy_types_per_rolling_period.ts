import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type counted per Rolling period (ADR 0103): which way its periods
  // run, back from each day taken or forward from the first, null on any
  // other row; how long each is; and its Allowance in one, whole and half
  // days, or whole minutes in hours. Its unit is in `unit`, null to leave
  // it to the layers above, and whether it's pro-rated in `pro_rate`,
  // required. No period is stored.
  //
  // Expand only (ADR 0012). Such a row also says it doesn't count, so the
  // server a deploy behind reads it safely, as a Type that doesn't.
  await db.schema
    .alterTable("policy_types")
    .addColumn("rolling_runs", "text", (col) =>
      col.check(sql`rolling_runs in ('forward', 'backward')`),
    )
    .addColumn("rolling_length", "smallint", (col) =>
      col.check(sql`rolling_length >= 1`),
    )
    .addColumn("rolling_length_unit", "text", (col) =>
      col.check(sql`rolling_length_unit in ('months', 'weeks')`),
    )
    .addColumn("rolling_allowance", sql`numeric(4, 1)`, (col) =>
      col.check(
        sql`rolling_allowance >= 0 and rolling_allowance * 2 = trunc(rolling_allowance * 2)`,
      ),
    )
    .addColumn("rolling_allowance_minutes", "integer", (col) =>
      col.check(sql`rolling_allowance_minutes >= 0`),
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_rolling_check",
      sql`
        (rolling_runs is null and rolling_length is null
          and rolling_length_unit is null and rolling_allowance is null
          and rolling_allowance_minutes is null)
        or (rolling_runs is not null and not withdrawn and not counts
          and window_opens_weeks is null and occasion_gives is null
          and pro_rate is not null
          and rolling_length is not null and rolling_length_unit is not null
          and rolling_length <= case when rolling_length_unit = 'months'
            then 12 else 52 end
          and (rolling_allowance is null)
            <> (rolling_allowance_minutes is null)
          and case unit when 'hours' then rolling_allowance is null
            when 'days' then rolling_allowance_minutes is null
            else unit is null end)
      `,
    )
    .execute();

  // The server a deploy behind writes a whole set without these columns.
  // Its write replaces all of the Type's settings, so they're cleared. It's
  // told by what no server that knows them writes with them: a row that
  // counts, is withdrawn, is counted per Arrival or per Occasion, or, for a
  // Type that doesn't count, says nothing of pro-rating.
  await sql`
    create function policy_types_rolling_replaced() returns trigger
    language plpgsql as $$
    begin
      if new.rolling_runs is not null
        and (new.withdrawn or new.counts or new.window_opens_weeks is not null
          or new.occasion_gives is not null or new.pro_rate is null) then
        new.rolling_runs := null;
        new.rolling_length := null;
        new.rolling_length_unit := null;
        new.rolling_allowance := null;
        new.rolling_allowance_minutes := null;
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger policy_types_rolling_replaced before update on policy_types
    for each row execute function policy_types_rolling_replaced()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger policy_types_rolling_replaced on policy_types`.execute(
    db,
  );
  await sql`drop function policy_types_rolling_replaced()`.execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_rolling_check")
    .execute();
  // As the server before reads one: it doesn't count, and isn't pro-rated.
  await sql`
    update policy_types set pro_rate = null where rolling_runs is not null
  `.execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropColumn("rolling_runs")
    .dropColumn("rolling_length")
    .dropColumn("rolling_length_unit")
    .dropColumn("rolling_allowance")
    .dropColumn("rolling_allowance_minutes")
    .execute();
}
