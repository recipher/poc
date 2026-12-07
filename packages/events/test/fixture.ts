/**
 * A stand-in App for `@poc/events`' own tests: an outbox and a History,
 * created as a publishing App's migrations create them, and a Copy, as a
 * receiving App's does. `migrate` lets `events_app` delete from the outbox.
 */
import type { Migrations, Seed } from "@poc/db";
import { sql, type Kysely } from "kysely";

import type { HistoryTable, OutboxTable } from "../src/server/index.ts";

export interface FixtureDatabase {
  outbox: OutboxTable;
  history: HistoryTable;
  thingCopies: ThingCopiesTable;
}

/** A Copy of some owning App's records, keeping each one's name. */
export interface ThingCopiesTable {
  id: string;
  name: string;
  archived: boolean;
  version: number;
}

export const migrations: Migrations = {
  "2026120900_create_outbox": {
    async up(db: Kysely<unknown>) {
      await sql`
        create table outbox (
          id text primary key,
          source text not null,
          detail_type text not null,
          detail jsonb not null,
          created_at timestamptz not null default now()
        )
      `.execute(db);
    },
    async down(db: Kysely<unknown>) {
      await sql`drop table outbox`.execute(db);
    },
  },
  "2026120901_create_thing_copies": {
    async up(db: Kysely<unknown>) {
      await sql`
        create table thing_copies (
          id text primary key,
          name text not null,
          archived boolean not null,
          version integer not null
        )
      `.execute(db);
    },
    async down(db: Kysely<unknown>) {
      await sql`drop table thing_copies`.execute(db);
    },
  },
  "2026120902_create_history": {
    async up(db: Kysely<unknown>) {
      await sql`
        create table history (
          id text primary key,
          record_kind text not null,
          record_id text not null,
          version integer not null,
          kind text not null,
          author jsonb not null,
          at timestamptz not null default now(),
          before jsonb,
          after jsonb not null,
          unique (record_kind, record_id, version)
        )
      `.execute(db);
    },
    async down(db: Kysely<unknown>) {
      await sql`drop table history`.execute(db);
    },
  },
};

export const seed: Seed<FixtureDatabase> = async () => {};

export const fixture = { app: "events", migrations, seed };
