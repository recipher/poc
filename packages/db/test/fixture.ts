/**
 * A stand-in App for `@poc/db`'s own tests: one small table, migrated and
 * seeded by the same harness the Apps use.
 */
import { sql, type ColumnType, type Kysely } from "kysely";

import type { Migrations, Seed } from "../src/index.ts";

export interface FixtureDatabase {
  things: {
    id: string;
    name: string;
    madeOn: string;
    madeAt: ColumnType<Date, Date | string, Date | string>;
  };
}

export const migrations: Migrations = {
  "2026120500_create_things": {
    async up(db: Kysely<unknown>) {
      await sql`
        create table things (
          id text primary key,
          name text not null,
          made_on date not null,
          made_at timestamptz not null
        )
      `.execute(db);
    },
    async down(db: Kysely<unknown>) {
      await sql`drop table things`.execute(db);
    },
  },
};

export const seed: Seed<FixtureDatabase> = async (db) => {
  await db
    .insertInto("things")
    .values([
      {
        id: "1",
        name: "Spanner",
        madeOn: "2024-02-29",
        madeAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "2",
        name: "50% off_cuts\\",
        madeOn: "2025-12-31",
        madeAt: "2026-01-01T00:00:00Z",
      },
    ])
    .onConflict((oc) =>
      oc.column("id").doUpdateSet((eb) => ({
        name: eb.ref("excluded.name"),
        madeOn: eb.ref("excluded.madeOn"),
        madeAt: eb.ref("excluded.madeAt"),
      })),
    )
    .execute();
};

export const fixture = { app: "fixture", migrations, seed };
