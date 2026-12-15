import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // A Type counted per Arrival (ADR 0083, 0084): its unit, weeks or
  // Working days; its Allowance for one Arrival, whole weeks or whole and
  // half days, null for no limit but the Window; another for two or more
  // children, null for the same, only with an Allowance; its Window, from
  // some weeks before the Arrival's date to some weeks, months or years
  // after, at most 18 years; and the most Blocks it's usually taken in,
  // null for any number. All null on any other row.
  //
  // Expand only (ADR 0012). Such a row also says "doesn't count, needs
  // approval, backdated without limit", so it passes the older checks and
  // the server a deploy behind reads it safely, as a Type that doesn't
  // count.
  await db.schema
    .alterTable("policy_types")
    .addColumn("arrival_unit", "text", (col) =>
      col.check(sql`arrival_unit in ('weeks', 'days')`),
    )
    .addColumn("arrival_allowance", sql`numeric(4, 1)`, (col) =>
      col.check(
        sql`arrival_allowance >= 0 and arrival_allowance * 2 = trunc(arrival_allowance * 2)`,
      ),
    )
    .addColumn("arrival_allowance_several", sql`numeric(4, 1)`, (col) =>
      col.check(
        sql`arrival_allowance_several >= 0 and arrival_allowance_several * 2 = trunc(arrival_allowance_several * 2)`,
      ),
    )
    .addColumn("window_opens_weeks", "smallint", (col) =>
      col.check(sql`window_opens_weeks between 0 and 52`),
    )
    .addColumn("window_closes", "smallint", (col) =>
      col.check(sql`window_closes >= 1`),
    )
    .addColumn("window_closes_unit", "text", (col) =>
      col.check(sql`window_closes_unit in ('weeks', 'months', 'years')`),
    )
    .addColumn("most_blocks", "smallint", (col) =>
      col.check(sql`most_blocks between 1 and 99`),
    )
    .execute();
  await db.schema
    .alterTable("policy_types")
    .addCheckConstraint(
      "policy_types_arrival_check",
      sql`
        (arrival_unit is null and arrival_allowance is null
          and arrival_allowance_several is null and window_opens_weeks is null
          and window_closes is null and window_closes_unit is null
          and most_blocks is null)
        or (arrival_unit is not null and not withdrawn and approval
          and backdating = 'unlimited' and not counts
          and window_opens_weeks is not null and window_closes is not null
          and window_closes_unit is not null
          and (arrival_allowance is not null or arrival_allowance_several is null)
          and (arrival_unit = 'days' or (
            arrival_allowance = trunc(arrival_allowance)
            and arrival_allowance_several = trunc(arrival_allowance_several)) is not false)
          and window_closes <= case window_closes_unit
            when 'weeks' then 939 when 'months' then 216 else 18 end)
      `,
    )
    .execute();

  // The server a deploy behind writes a whole set without these columns:
  // an upsert that makes the Type count per Leave year, or not count with
  // other settings, or withdraws it. Such a write replaces the per-Arrival
  // setting, so it's cleared, as the lowest layer replaces all of a Type's
  // settings. A write that leaves the row as "doesn't count, needs
  // approval, backdated without limit" keeps it: the older server writes
  // nothing for the settings a row already has.
  await sql`
    create function policy_types_arrival_replaced() returns trigger
    language plpgsql as $$
    begin
      if new.arrival_unit is not null
        and new.arrival_unit is not distinct from old.arrival_unit
        and (new.withdrawn or new.counts or not new.approval
          or new.backdating is distinct from 'unlimited') then
        new.arrival_unit := null;
        new.arrival_allowance := null;
        new.arrival_allowance_several := null;
        new.window_opens_weeks := null;
        new.window_closes := null;
        new.window_closes_unit := null;
        new.most_blocks := null;
      end if;
      return new;
    end
    $$
  `.execute(db);
  await sql`
    create trigger policy_types_arrival_replaced before update on policy_types
    for each row execute function policy_types_arrival_replaced()
  `.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger policy_types_arrival_replaced on policy_types`.execute(
    db,
  );
  await sql`drop function policy_types_arrival_replaced()`.execute(db);
  await db.schema
    .alterTable("policy_types")
    .dropConstraint("policy_types_arrival_check")
    .execute();
  await db.schema
    .alterTable("policy_types")
    .dropColumn("arrival_unit")
    .dropColumn("arrival_allowance")
    .dropColumn("arrival_allowance_several")
    .dropColumn("window_opens_weeks")
    .dropColumn("window_closes")
    .dropColumn("window_closes_unit")
    .dropColumn("most_blocks")
    .execute();
}
