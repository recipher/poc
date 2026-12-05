import { sql, type Kysely } from "kysely";
import { describe, expect, it } from "vitest";

import { fixture } from "../test/fixture.ts";
import { migrate } from "./migrate.ts";
import { testDb } from "./testing/index.ts";

const owner = await testDb({ owner: true });

const options = { app: "fixture", appPassword: "fixture_app" };

async function exists(table: string): Promise<boolean> {
  const { rows } = await sql<{
    found: string | null;
  }>`select to_regclass(${table})::text as found`.execute(owner);
  return rows[0].found !== null;
}

describe("migrate", () => {
  it("returns the latest migration applied", async () => {
    expect(
      await migrate(owner, { ...options, migrations: fixture.migrations }),
    ).toEqual({ migration: "2026120500_create_things" });
  });

  it("throws a failing migration's error and rolls back its batch", async () => {
    const migrations = {
      ...fixture.migrations,
      "2026120501_create_extras": {
        async up(db: Kysely<unknown>) {
          await sql`create table extras (id text primary key)`.execute(db);
        },
      },
      "2026120502_broken": {
        async up() {
          throw new Error("Broken migration");
        },
      },
    };

    await expect(migrate(owner, { ...options, migrations })).rejects.toThrow(
      "Broken migration",
    );
    expect(await exists("extras")).toBe(false);
    expect(
      await migrate(owner, { ...options, migrations: fixture.migrations }),
    ).toEqual({ migration: "2026120500_create_things" });
  });
});
