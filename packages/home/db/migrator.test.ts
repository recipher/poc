import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `HomeMigrator` gets when deployed, pointed at this file's
 * copy: `HomeCluster` (the master user, here the owner) and
 * `HomeDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("home", database);
  process.env.SST_RESOURCE_HomeCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_HomeDatabase = JSON.stringify({
    ...appConnection("home", database),
    ssl: false,
  });
});

afterEach(() => {
  delete process.env.SEED;
});

describe("Home's migrator", () => {
  it("migrates Home's database and returns its latest migration", async () => {
    expect(await handler()).toEqual({
      migration: "2026120500_create_dashboard",
    });
  });

  it("puts back the seed's activity when SEED is set", async () => {
    await owner.deleteFrom("activity").execute();

    process.env.SEED = "true";
    await handler();

    const activity = await owner.selectFrom("activity").select("id").execute();
    expect(activity).toHaveLength(6);
  });
});
