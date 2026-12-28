import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // The email domains an External payroll provider's members must be at
  // (ADR 0110), each lowercased, in order. Expand only (ADR 0012): the old
  // server's adds take the default.
  await db.schema
    .alterTable("payroll_providers")
    .addColumn("domains", sql`text[]`, (col) =>
      col.notNull().defaultTo(sql`'{}'`),
    )
    .execute();

  // Each Payroll provider's members, by email, as an Operations team's.
  await db.schema
    .createTable("payroll_provider_members")
    .addColumn("payroll_provider_id", "text", (col) =>
      col.notNull().references("payroll_providers.id").onDelete("cascade"),
    )
    // Trimmed and lowercased by the App before it's kept.
    .addColumn("email", "text", (col) =>
      col.notNull().check(sql`email <> '' and email = lower(btrim(email))`),
    )
    // The day, in the UK, the membership ends unless it's renewed.
    .addColumn("ends_on", "date", (col) => col.notNull())
    // The `ends_on` a reminder has been sent for, so each goes once, and a
    // renewed membership is due another.
    .addColumn("reminded_for", "date")
    // The App's role may not delete, so a row stays once its membership ends.
    .addColumn("removed", "boolean", (col) => col.notNull().defaultTo(false))
    .addPrimaryKeyConstraint("payroll_provider_members_pkey", [
      "payroll_provider_id",
      "email",
    ])
    .execute();

  // Whether an email is a member of any provider, as the tuple drain asks.
  await db.schema
    .createIndex("payroll_provider_members_email_idx")
    .on("payroll_provider_members")
    .column("email")
    .execute();

  // Its tuples, by the functions and outbox Operations teams' members made
  // (`2026122800_create_operations_team_members`).
  await sql`
    create trigger payroll_providers_enqueue_tuples
    after insert on payroll_providers
    for each row execute function enqueue_record_tuples('payroll_provider')`.execute(
    db,
  );
  // Not for a renewal or a reminder, which change nobody's access.
  await sql`
    create trigger payroll_provider_members_enqueue_tuples
    after insert or update of email, removed on payroll_provider_members
    for each row execute function
      enqueue_member_tuples('payroll_provider', 'payroll_provider_id')`.execute(
    db,
  );
  // Archiving a Payroll provider stops its members, and restoring it brings
  // them back, so either names every one.
  await sql`
    create function enqueue_payroll_provider_archived_tuples() returns trigger
    language plpgsql as $$
    begin
      insert into tuple_outbox (record_id, after)
      select new.id, jsonb_build_object(
        'type', 'payroll_provider',
        'members', coalesce(jsonb_agg(email order by email), '[]'::jsonb)
      )
      from payroll_provider_members
      where payroll_provider_id = new.id and not removed;
      return null;
    end
    $$`.execute(db);
  await sql`
    create trigger payroll_providers_enqueue_archived_tuples
    after update of archived on payroll_providers
    for each row when (old.archived is distinct from new.archived)
    execute function enqueue_payroll_provider_archived_tuples()`.execute(db);

  // The Payroll providers there are already, for their `platform`, by which
  // an Administrator views one's files' records.
  await sql`
    insert into tuple_outbox (record_id, after)
    select id, '{"type": "payroll_provider", "members": []}'::jsonb
    from payroll_providers
    order by id`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger payroll_providers_enqueue_archived_tuples on payroll_providers`.execute(
    db,
  );
  await sql`drop function enqueue_payroll_provider_archived_tuples()`.execute(
    db,
  );
  await sql`drop trigger payroll_providers_enqueue_tuples on payroll_providers`.execute(
    db,
  );
  await db.schema.dropTable("payroll_provider_members").execute();
  // The code before this can't read a Payroll provider's rows.
  await sql`delete from tuple_outbox where after ->> 'type' = 'payroll_provider'`.execute(
    db,
  );
  await db.schema
    .alterTable("payroll_providers")
    .dropColumn("domains")
    .execute();
}
