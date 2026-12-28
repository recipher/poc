import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // Each Operations team's members, by email (ADR 0109). Expand only (ADR
  // 0012): the old server never reads it.
  await db.schema
    .createTable("operations_team_members")
    .addColumn("operations_team_id", "text", (col) =>
      col.notNull().references("operations_teams.id").onDelete("cascade"),
    )
    // Trimmed and lowercased by the App before it's kept.
    .addColumn("email", "text", (col) =>
      col.notNull().check(sql`email <> '' and email = lower(btrim(email))`),
    )
    // The App's role may not delete, so a removed member's row stays, until
    // they're added again.
    .addColumn("removed", "boolean", (col) => col.notNull().defaultTo(false))
    .addPrimaryKeyConstraint("operations_team_members_pkey", [
      "operations_team_id",
      "email",
    ])
    .execute();

  // Whether an email is a member of any team, as the tuple drain asks.
  await db.schema
    .createIndex("operations_team_members_email_idx")
    .on("operations_team_members")
    .column("email")
    .execute();

  // Records whose FGA tuples are to be written (ADR 0034), until a drain
  // has written them (`@poc/fga/server`): one outbox for every kind of
  // record Entities keeps members of, each row's states saying which. Its
  // ids are ULIDs, so no two kinds share one.
  await db.schema
    .createTable("tuple_outbox")
    .addColumn("id", "bigint", (col) =>
      col.primaryKey().generatedAlwaysAsIdentity(),
    )
    .addColumn("record_id", "text", (col) => col.notNull())
    // `{ type, members }`: the record's type in FGA, and the emails whose
    // membership the change touched.
    .addColumn("before", "jsonb")
    .addColumn("after", "jsonb", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();
  // `migrate` lets `entities_app` delete from it once it exists, as a drain
  // deletes the rows it wrote.

  // Every path that adds a record or changes its members enqueues: the
  // App's writes, an Email change's, the seed, and hand-written SQL. Both
  // functions take the record's type in FGA, so each kind of record's
  // triggers share them; the second takes its id's column too.
  await sql`
    create function enqueue_record_tuples() returns trigger
    language plpgsql as $$
    begin
      insert into tuple_outbox (record_id, after) values (
        new.id,
        jsonb_build_object('type', tg_argv[0], 'members', '[]'::jsonb)
      );
      return null;
    end
    $$`.execute(db);
  await sql`
    create function enqueue_member_tuples() returns trigger
    language plpgsql as $$
    begin
      insert into tuple_outbox (record_id, before, after) values (
        to_jsonb(new) ->> tg_argv[1],
        case when tg_op = 'UPDATE' and old.email <> new.email then jsonb_build_object(
          'type', tg_argv[0], 'members', jsonb_build_array(old.email)
        ) end,
        jsonb_build_object(
          'type', tg_argv[0], 'members', jsonb_build_array(new.email)
        )
      );
      return null;
    end
    $$`.execute(db);
  await sql`
    create trigger operations_teams_enqueue_tuples
    after insert on operations_teams
    for each row execute function enqueue_record_tuples('operations_team')`.execute(
    db,
  );
  await sql`
    create trigger operations_team_members_enqueue_tuples
    after insert or update on operations_team_members
    for each row execute function
      enqueue_member_tuples('operations_team', 'operations_team_id')`.execute(
    db,
  );

  // The teams there are already, for their `platform`, by which an
  // Administrator views a team's files' records.
  await sql`
    insert into tuple_outbox (record_id, after)
    select id, '{"type": "operations_team", "members": []}'::jsonb
    from operations_teams
    order by id`.execute(db);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`drop trigger operations_teams_enqueue_tuples on operations_teams`.execute(
    db,
  );
  await db.schema.dropTable("operations_team_members").execute();
  await sql`drop function enqueue_member_tuples()`.execute(db);
  await sql`drop function enqueue_record_tuples()`.execute(db);
  await db.schema.dropTable("tuple_outbox").execute();
}
