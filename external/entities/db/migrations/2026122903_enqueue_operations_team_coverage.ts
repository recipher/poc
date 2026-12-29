import { sql, type Kysely } from "kysely";

// Migrations are frozen in time: they use `Kysely<any>` and no App code.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function up(db: Kysely<any>): Promise<void> {
  // An HR or Account team is linked in FGA to its Region or Country while it
  // isn't Archived (ADR 0123), so a change to any of them enqueues it, its
  // states naming the old link and the new. The kind is read through
  // `to_jsonb`, so nothing here depends on its column. A server a deploy
  // behind reads only a state's `type` and `members`. There's nothing to
  // enqueue: every team from before kinds is a Payroll team.
  await sql`
    create function enqueue_operations_team_coverage_tuples() returns trigger
    language plpgsql as $$
    declare
      team_kind text := to_jsonb(new) ->> 'kind';
    begin
      if team_kind in ('hr', 'account') then
        insert into tuple_outbox (record_id, before, after) values (
          new.id,
          jsonb_build_object(
            'type', 'operations_team', 'members', '[]'::jsonb,
            'kind', team_kind, 'country', old.country, 'region', old.region,
            'archived', old.archived
          ),
          jsonb_build_object(
            'type', 'operations_team', 'members', '[]'::jsonb,
            'kind', team_kind, 'country', new.country, 'region', new.region,
            'archived', new.archived
          )
        );
      end if;
      return null;
    end
    $$`.execute(db);
  await sql`
    create trigger operations_teams_enqueue_coverage_tuples
    after update of country, region, archived on operations_teams
    for each row when (
      (old.country, old.region, old.archived)
        is distinct from (new.country, new.region, new.archived)
    )
    execute function enqueue_operations_team_coverage_tuples()`.execute(db);

  // Which Apps a member gets goes by their team's kind, so a change to a
  // member names it too, for the drain to check only that kind's.
  await sql`
    create function enqueue_operations_team_member_tuples() returns trigger
    language plpgsql as $$
    declare
      team_kind text := (
        select to_jsonb(team) ->> 'kind' from operations_teams as team
        where team.id = new.operations_team_id
      );
    begin
      insert into tuple_outbox (record_id, before, after) values (
        new.operations_team_id,
        case when tg_op = 'UPDATE' and old.email <> new.email then jsonb_build_object(
          'type', 'operations_team', 'members', jsonb_build_array(old.email),
          'kind', team_kind
        ) end,
        jsonb_build_object(
          'type', 'operations_team', 'members', jsonb_build_array(new.email),
          'kind', team_kind
        )
      );
      return null;
    end
    $$`.execute(db);
  await sql`
    create or replace trigger operations_team_members_enqueue_tuples
    after insert or update on operations_team_members
    for each row execute function enqueue_operations_team_member_tuples()`.execute(
    db,
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    create or replace trigger operations_team_members_enqueue_tuples
    after insert or update on operations_team_members
    for each row execute function
      enqueue_member_tuples('operations_team', 'operations_team_id')`.execute(
    db,
  );
  await sql`drop function enqueue_operations_team_member_tuples()`.execute(db);
  await sql`drop trigger operations_teams_enqueue_coverage_tuples on operations_teams`.execute(
    db,
  );
  await sql`drop function enqueue_operations_team_coverage_tuples()`.execute(
    db,
  );
}
