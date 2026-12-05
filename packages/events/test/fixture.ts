/**
 * A stand-in publishing App for `@poc/events`' own tests: just an outbox,
 * created as an App's migration creates it, and `DELETE` on it for
 * `events_app`.
 */
import type { Migrations, Seed } from "@poc/db";
import { sql, type Kysely } from "kysely";

import type { OutboxTable } from "../src/server/index.ts";

export interface FixtureDatabase {
  outbox: OutboxTable;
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
      await sql`grant delete on outbox to events_app`.execute(db);
    },
    async down(db: Kysely<unknown>) {
      await sql`drop table outbox`.execute(db);
    },
  },
};

export const seed: Seed<FixtureDatabase> = async () => {};

export const fixture = { app: "events", migrations, seed };
