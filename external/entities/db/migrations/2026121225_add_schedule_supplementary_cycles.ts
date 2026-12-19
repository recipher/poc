import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Expand only (ADR 0012): a Schedule or Generation may be a Supplementary
  // cycle's (ADR 0089), its Pay group kept on every row; none is the
  // Regular cycle's, as every row the server a deploy behind writes is.
  // The composite key holds a row's cycle to its own Pay group. ADR 0057's
  // guard lets nothing but `kept` change, so a Schedule never moves
  // between cycles.
  for (const table of ["schedules", "generations"]) {
    await db.schema
      .alterTable(table)
      .addColumn("supplementary_cycle_id", "text")
      .execute();
    await sql`
      alter table ${sql.id(table)}
      add constraint ${sql.id(`${table}_supplementary_cycle_fkey`)}
      foreign key (supplementary_cycle_id, pay_group_id)
      references supplementary_cycles (id, pay_group_id)
    `.execute(db);
  }
  // A cycle's Generations, newest first.
  await sql`create index generations_supplementary_cycle_id_idx on generations (supplementary_cycle_id, made_at) where supplementary_cycle_id is not null`.execute(
    db,
  );

  // v1's keys hold for the Regular cycle's rows alone: a Supplementary
  // cycle's Schedules have keys of their own, a Draft and a Live at most
  // for each of its periods, numbered within it. Each is built before the
  // one it replaces goes, so no moment goes unguarded.
  const regular = sql`supplementary_cycle_id is null`;
  await sql`create unique index schedules_regular_draft_key on schedules (pay_group_id, period_first_day) where state = 'draft' and ${regular}`.execute(
    db,
  );
  await sql`drop index schedules_draft_key`.execute(db);
  await sql`alter index schedules_regular_draft_key rename to schedules_draft_key`.execute(
    db,
  );
  await sql`create unique index schedules_regular_live_key on schedules (pay_group_id, period_first_day) where state = 'live' and ${regular}`.execute(
    db,
  );
  await sql`drop index schedules_live_key`.execute(db);
  await sql`alter index schedules_regular_live_key rename to schedules_live_key`.execute(
    db,
  );
  await sql`create unique index schedules_regular_number_key on schedules (pay_group_id, period_first_day, number) where ${regular}`.execute(
    db,
  );
  await sql`alter table schedules drop constraint schedules_number_key`.execute(
    db,
  );
  await sql`alter index schedules_regular_number_key rename to schedules_number_key`.execute(
    db,
  );

  await sql`create unique index schedules_supplementary_draft_key on schedules (supplementary_cycle_id, period_first_day) where state = 'draft' and supplementary_cycle_id is not null`.execute(
    db,
  );
  await sql`create unique index schedules_supplementary_live_key on schedules (supplementary_cycle_id, period_first_day) where state = 'live' and supplementary_cycle_id is not null`.execute(
    db,
  );
  await sql`create unique index schedules_supplementary_number_key on schedules (supplementary_cycle_id, period_first_day, number) where supplementary_cycle_id is not null`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`delete from schedules where supplementary_cycle_id is not null`.execute(
    db,
  );
  await sql`delete from generations where supplementary_cycle_id is not null`.execute(
    db,
  );
  for (const key of ["draft", "live", "number"]) {
    await sql`drop index ${sql.id(`schedules_supplementary_${key}_key`)}`.execute(
      db,
    );
  }
  await sql`drop index schedules_number_key`.execute(db);
  await sql`alter table schedules add constraint schedules_number_key unique (pay_group_id, period_first_day, number)`.execute(
    db,
  );
  await sql`drop index schedules_live_key`.execute(db);
  await sql`create unique index schedules_live_key on schedules (pay_group_id, period_first_day) where state = 'live'`.execute(
    db,
  );
  await sql`drop index schedules_draft_key`.execute(db);
  await sql`create unique index schedules_draft_key on schedules (pay_group_id, period_first_day) where state = 'draft'`.execute(
    db,
  );
  await sql`drop index generations_supplementary_cycle_id_idx`.execute(db);
  for (const table of ["schedules", "generations"]) {
    await db.schema
      .alterTable(table)
      .dropColumn("supplementary_cycle_id")
      .execute();
  }
}
