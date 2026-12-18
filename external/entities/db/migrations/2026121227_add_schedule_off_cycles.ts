import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a Schedule or Generation may be an Off-cycle's
  // (ADR 0089), its Pay group kept on every row, and never a Supplementary
  // cycle's too. The composite key holds a row's Off-cycle to its own Pay
  // group. ADR 0057's guard lets nothing but `kept` change, so a Schedule
  // never moves between an Off-cycle and a Cycle.
  for (const table of ["schedules", "generations"]) {
    await db.schema
      .alterTable(table)
      .addColumn("off_cycle_id", "text")
      .execute();
    await sql`
      alter table ${sql.id(table)}
      add constraint ${sql.id(`${table}_off_cycle_fkey`)}
      foreign key (off_cycle_id, pay_group_id)
      references off_cycles (id, pay_group_id)
    `.execute(db);
    await sql`
      alter table ${sql.id(table)}
      add constraint ${sql.id(`${table}_cycle_check`)}
      check (num_nonnulls(supplementary_cycle_id, off_cycle_id) <= 1)
    `.execute(db);
  }
  // An Off-cycle has no Pay period: its Schedules have none, and its
  // Generations no range, while every other row keeps both, as every row
  // the server a deploy behind writes does.
  await sql`alter table schedules alter column period_first_day drop not null, alter column period_last_day drop not null`.execute(
    db,
  );
  await sql`
    alter table schedules add constraint schedules_off_cycle_period_check check (
      (period_first_day is null) = (off_cycle_id is not null)
      and (period_last_day is null) = (off_cycle_id is not null)
    )
  `.execute(db);
  await sql`alter table generations alter column from_first_day drop not null, alter column to_first_day drop not null`.execute(
    db,
  );
  await sql`
    alter table generations add constraint generations_off_cycle_range_check check (
      (from_first_day is null) = (off_cycle_id is not null)
      and (to_first_day is null) = (off_cycle_id is not null)
    )
  `.execute(db);
  // An Off-cycle's Generations, newest first.
  await sql`create index generations_off_cycle_id_idx on generations (off_cycle_id, made_at) where off_cycle_id is not null`.execute(
    db,
  );

  // v1's keys hold for the Regular cycle's rows alone, as they did: an
  // Off-cycle's rows have no period, so they never met them, but each is
  // narrowed to say so. Each is built before the one it replaces goes, so
  // no moment goes unguarded. The Supplementary cycles' keys need nothing:
  // a row with a Supplementary cycle has no Off-cycle.
  const regular = sql`supplementary_cycle_id is null and off_cycle_id is null`;
  for (const [key, columns, where] of [
    ["draft", sql`pay_group_id, period_first_day`, sql`state = 'draft' and`],
    ["live", sql`pay_group_id, period_first_day`, sql`state = 'live' and`],
    ["number", sql`pay_group_id, period_first_day, number`, sql``],
  ] as const) {
    await sql`create unique index ${sql.id(`schedules_regular_${key}_key`)} on schedules (${columns}) where ${where} ${regular}`.execute(
      db,
    );
    await sql`drop index ${sql.id(`schedules_${key}_key`)}`.execute(db);
    await sql`alter index ${sql.id(`schedules_regular_${key}_key`)} rename to ${sql.id(`schedules_${key}_key`)}`.execute(
      db,
    );
  }

  // An Off-cycle has a Draft and a Live at most, numbered within it.
  await sql`create unique index schedules_off_cycle_draft_key on schedules (off_cycle_id) where state = 'draft' and off_cycle_id is not null`.execute(
    db,
  );
  await sql`create unique index schedules_off_cycle_live_key on schedules (off_cycle_id) where state = 'live' and off_cycle_id is not null`.execute(
    db,
  );
  await sql`create unique index schedules_off_cycle_number_key on schedules (off_cycle_id, number) where off_cycle_id is not null`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`delete from schedules where off_cycle_id is not null`.execute(db);
  await sql`delete from generations where off_cycle_id is not null`.execute(db);
  for (const key of ["draft", "live", "number"]) {
    await sql`drop index ${sql.id(`schedules_off_cycle_${key}_key`)}`.execute(
      db,
    );
  }
  const regular = sql`supplementary_cycle_id is null`;
  await sql`drop index schedules_number_key`.execute(db);
  await sql`create unique index schedules_number_key on schedules (pay_group_id, period_first_day, number) where ${regular}`.execute(
    db,
  );
  await sql`drop index schedules_live_key`.execute(db);
  await sql`create unique index schedules_live_key on schedules (pay_group_id, period_first_day) where state = 'live' and ${regular}`.execute(
    db,
  );
  await sql`drop index schedules_draft_key`.execute(db);
  await sql`create unique index schedules_draft_key on schedules (pay_group_id, period_first_day) where state = 'draft' and ${regular}`.execute(
    db,
  );
  await sql`drop index generations_off_cycle_id_idx`.execute(db);
  await sql`alter table generations drop constraint generations_off_cycle_range_check`.execute(
    db,
  );
  await sql`alter table generations alter column from_first_day set not null, alter column to_first_day set not null`.execute(
    db,
  );
  await sql`alter table schedules drop constraint schedules_off_cycle_period_check`.execute(
    db,
  );
  await sql`alter table schedules alter column period_first_day set not null, alter column period_last_day set not null`.execute(
    db,
  );
  for (const table of ["schedules", "generations"]) {
    await db.schema.alterTable(table).dropColumn("off_cycle_id").execute();
  }
}
