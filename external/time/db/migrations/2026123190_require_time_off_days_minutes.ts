import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The contract of Time v5's counted days' minutes (ADR 0012): every
  // server now writes them. A counted day the server before v5 wrote in
  // the meantime has none: it gets its amount × the Standard day in force
  // for its Worker, from the nearest layer of their stack that sets one
  // (their Account's in their Country, unless Archived, then their
  // Country's, then the Default's), 8h where none does. A Half day of an
  // odd Standard day rounds to the minute. Then minutes are required.
  await sql`
    update time_off_days set minutes = round(time_off_days.amount * coalesce((
      select policies.standard_day_minutes
      from time_off
      join worker_copies on worker_copies.id = time_off.worker_id
      left join account_copies on account_copies.id = worker_copies.account_id
      join policies on not policies.removed
        and policies.standard_day_minutes is not null
        and (policies.country is null
          or (policies.country = worker_copies.country
            and (policies.account_id is null
              or (policies.account_id = worker_copies.account_id
                and not coalesce(account_copies.archived, false)))))
      where time_off.id = time_off_days.time_off_id
      order by (policies.country is not null)::int
        + (policies.account_id is not null)::int desc
      limit 1
    ), 480))
    where minutes is null
  `.execute(db);
  await db.schema
    .alterTable("time_off_days")
    .alterColumn("minutes", (col) => col.setNotNull())
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("time_off_days")
    .alterColumn("minutes", (col) => col.dropNotNull())
    .execute();
}
