/**
 * A stand-in App for `@poc/events`' own tests: an outbox and a History
 * (`@poc/history`'s migration), created as a publishing App's migrations
 * create them, a Copy, as a receiving App's does, and an owning App's
 * Legal Entities, for `reseed`. `migrate` lets
 * `events_app` delete from the outbox.
 */
import type { Author, Migrations, Seed } from "@poc/db";
import { historyMigration, type HistoryTable } from "@poc/history";
import { sql, type Generated, type Kysely } from "kysely";

import type { OutboxTable } from "../src/server/index.ts";

export interface FixtureDatabase {
  outbox: OutboxTable;
  history: HistoryTable;
  thingCopies: ThingCopiesTable;
  legalEntities: LegalEntitiesTable;
}

/**
 * An owning App's records for `reseed`: Entities' Legal Entities, with a
 * column its Events don't carry, `payroll_provider_id`.
 */
export interface LegalEntitiesTable {
  id: string;
  legalName: string;
  country: string;
  registrationNumber: string | null;
  accountId: string | null;
  payrollProviderId: string | null;
  archived: Generated<boolean>;
  version: Generated<number>;
  createdAt: Generated<Date>;
  createdBy: Author;
  updatedAt: Generated<Date>;
  updatedBy: Author;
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
  "2026120902_create_history": historyMigration,
  "2026120903_create_legal_entities": {
    async up(db: Kysely<unknown>) {
      await sql`
        create table legal_entities (
          id text primary key,
          legal_name text not null,
          country text not null,
          registration_number text,
          account_id text,
          payroll_provider_id text,
          archived boolean not null default false,
          version integer not null default 1,
          created_at timestamptz not null default now(),
          created_by jsonb not null,
          updated_at timestamptz not null default now(),
          updated_by jsonb not null
        )
      `.execute(db);
    },
    async down(db: Kysely<unknown>) {
      await sql`drop table legal_entities`.execute(db);
    },
  },
};

export const seed: Seed<FixtureDatabase> = async () => {};

export const fixture = { app: "events", migrations, seed };
