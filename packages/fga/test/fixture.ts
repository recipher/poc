/**
 * A stand-in App for `@poc/fga/server`'s own tests: a tuple outbox and a
 * list cache, created as a tuple-writing App's migrations create them, and
 * its records, Things, each with an Owner, a Group (a `related` tuple) and a
 * Helper (who holds `app:thing#helper`, a grant). A trigger enqueues a
 * Thing's tuples whenever one of those changes, as Worker's does. `migrate`
 * lets `fga_app` delete from the tuple outbox.
 */
import type { Migrations, Seed } from "@poc/db";
import { sql, type Generated, type Kysely } from "kysely";

import type {
  ListCacheTable,
  TupleOutboxTable,
  TupleSource,
} from "../src/server/index.ts";
import { listCache } from "../src/server/index.ts";

export interface FixtureDatabase {
  things: ThingsTable;
  tupleOutbox: TupleOutboxTable;
  listCache: ListCacheTable;
}

export interface ThingsTable {
  id: string;
  ownerEmail: string;
  groupId: string | null;
  helperEmail: string | null;
  archived: Generated<boolean>;
}

/** A Thing's state in the outbox, as the trigger puts it. */
export interface ThingState {
  ownerEmail: string;
  groupId: string | null;
  helperEmail: string | null;
}

export const migrations: Migrations = {
  "2026121500_create_things": {
    async up(db: Kysely<unknown>) {
      await sql`
        create table things (
          id text primary key,
          owner_email text not null,
          group_id text,
          helper_email text,
          archived boolean not null default false
        )
      `.execute(db);
      await sql`
        create table tuple_outbox (
          id bigint primary key generated always as identity,
          record_id text not null,
          before jsonb,
          after jsonb not null,
          created_at timestamptz not null default now()
        )
      `.execute(db);
      await sql`
        create function enqueue_thing_tuples() returns trigger
        language plpgsql as $$
        begin
          insert into tuple_outbox (record_id, before, after) values (
            new.id,
            case when tg_op = 'UPDATE' then jsonb_build_object(
              'ownerEmail', old.owner_email,
              'groupId', old.group_id,
              'helperEmail', old.helper_email)
            end,
            jsonb_build_object(
              'ownerEmail', new.owner_email,
              'groupId', new.group_id,
              'helperEmail', new.helper_email)
          );
          return null;
        end
        $$`.execute(db);
      await sql`
        create trigger things_enqueue_tuples
        after insert or update of owner_email, group_id, helper_email on things
        for each row execute function enqueue_thing_tuples()`.execute(db);
      await sql`
        create table list_cache (
          email text not null,
          relation text not null,
          type text not null,
          ids text[] not null,
          fetched_at timestamptz not null,
          primary key (email, relation, type)
        )
      `.execute(db);
    },
    async down(db: Kysely<unknown>) {
      await sql`drop table list_cache`.execute(db);
      await sql`drop table things`.execute(db);
      await sql`drop function enqueue_thing_tuples()`.execute(db);
      await sql`drop table tuple_outbox`.execute(db);
    },
  },
};

export const seed: Seed<FixtureDatabase> = async () => {};

export const fixture = { app: "fga", migrations, seed };

/** Things' `TupleSource`, as an App would write its records'. */
export const thingSource: TupleSource<FixtureDatabase, ThingState> = {
  type: "thing",
  async read(db, ids) {
    if (ids.length === 0) return new Map();
    const rows = await db
      .selectFrom("things")
      .select(["id", "ownerEmail", "groupId", "helperEmail"])
      .where("id", "in", ids)
      .execute();
    return new Map(rows.map(({ id, ...state }) => [id, state]));
  },
  owner: (state) => state.ownerEmail,
  related: (id, { groupId }) =>
    groupId
      ? [{ user: `group:${groupId}`, relation: "group", object: `thing:${id}` }]
      : [],
  async owning(db, emails) {
    const rows = await db
      .selectFrom("things")
      .select(sql<string>`lower(trim(owner_email))`.as("email"))
      .distinct()
      .where(sql<string>`lower(trim(owner_email))`, "in", emails)
      .execute();
    return rows.map((row) => row.email);
  },
  grants: [
    {
      object: "app:thing",
      relation: "helper",
      emails: ({ helperEmail }) => (helperEmail ? [helperEmail] : []),
      async holding(db, emails) {
        const rows = await db
          .selectFrom("things")
          .select(sql<string>`lower(trim(helper_email))`.as("email"))
          .distinct()
          .where(sql<string>`lower(trim(helper_email))`, "in", emails)
          .execute();
        return rows.map((row) => row.email);
      },
    },
  ],
  async ids(db) {
    const rows = await db
      .selectFrom("things")
      .select("id")
      .orderBy("id")
      .execute();
    return rows.map((row) => row.id);
  },
  clearLists: (db, emails) => listCache(db).clear(emails),
};
