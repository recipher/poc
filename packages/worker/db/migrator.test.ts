import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `WorkerMigrator` gets when deployed, pointed at this file's
 * copy: `WorkerCluster` (the master user, here the owner) and
 * `WorkerDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("worker", database);
  process.env.SST_RESOURCE_WorkerCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_WorkerDatabase = JSON.stringify({
    ...appConnection("worker", database),
    ssl: false,
  });
});

afterEach(() => {
  delete process.env.SEED;
});

describe("Worker's migrator", () => {
  it("migrates Worker's database and returns its latest migration", async () => {
    expect(await handler()).toEqual({
      migration: "2026120700_drop_worker_country_default",
    });
  });

  it("puts back the seed's Workers when SEED is set", async () => {
    await owner.deleteFrom("workers").execute();

    process.env.SEED = "true";
    await handler();

    const workers = await owner.selectFrom("workers").select("id").execute();
    expect(workers).toHaveLength(48);
  });
});
