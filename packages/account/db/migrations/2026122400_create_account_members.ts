import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each Account's Account members, by email, and the Account roles each
  // holds there (ADR 0062). Expand only (ADR 0012): the old server never
  // reads it.
  await db.schema
    .createTable("account_members")
    // The Account's id. Accounts are never deleted, so, as the History's
    // `record_id`, it needs no foreign key.
    .addColumn("account_id", "text", (col) => col.notNull())
    // Trimmed and lowercased by the App before it's kept.
    .addColumn("email", "text", (col) =>
      col.notNull().check(sql`email <> '' and email = lower(btrim(email))`),
    )
    // The Account roles held, each an `account` relation in FGA. None once
    // the member is removed: the App's role may not delete, so a removed
    // member's row stays, holding no role, until they're added again.
    .addColumn("roles", sql`text[]`, (col) =>
      col
        .notNull()
        .defaultTo(sql`'{}'`)
        .check(
          sql`roles <@ array['payroll_manager', 'workforce_manager']::text[]`,
        ),
    )
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    // A User is a member of an Account at most once.
    .addPrimaryKeyConstraint("account_members_pkey", ["account_id", "email"])
    .execute();

  // Whether an email is a member of any Account, as the tuple drain asks.
  await db.schema
    .createIndex("account_members_email_idx")
    .on("account_members")
    .column("email")
    .execute();

  // A change to an Account's members enqueues the Account's tuples, as a
  // change to its Owner does (ADR 0034), so every path enqueues: the App's
  // writes, the seed and hand-written SQL. Each row's states name the
  // Account's Owner now and the one member, with the roles they held
  // before and after, so a drain one deploy behind still reads its
  // `ownerEmail`.
  await sql`
    create function enqueue_account_member_tuples() returns trigger
    language plpgsql as $$
    declare
      account_owner text;
    begin
      select owner_email into account_owner from accounts where id = new.account_id;
      insert into tuple_outbox (record_id, before, after) values (
        new.account_id,
        case when tg_op = 'UPDATE'
          then jsonb_build_object(
            'ownerEmail', account_owner,
            'members', jsonb_build_array(jsonb_build_object(
              'email', old.email, 'roles', to_jsonb(old.roles)
            ))
          )
        end,
        jsonb_build_object(
          'ownerEmail', account_owner,
          'members', jsonb_build_array(jsonb_build_object(
            'email', new.email, 'roles', to_jsonb(new.roles)
          ))
        )
      );
      return null;
    end
    $$`.execute(db);
  await sql`
    create trigger account_members_enqueue_tuples_on_insert
    after insert on account_members
    for each row execute function enqueue_account_member_tuples()`.execute(db);
  await sql`
    create trigger account_members_enqueue_tuples_on_update
    after update of email, roles on account_members
    for each row
    when (old.email is distinct from new.email
      or old.roles is distinct from new.roles)
    execute function enqueue_account_member_tuples()`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("account_members").execute();
  await sql`drop function enqueue_account_member_tuples()`.execute(db);
}
