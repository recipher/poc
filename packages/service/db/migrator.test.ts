// @vitest-environment node
import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `ServiceMigrator` gets when deployed, pointed at this file's
 * copy: `ServiceCluster` (the master user, here the owner) and
 * `ServiceDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("service", database);
  process.env.SST_RESOURCE_ServiceCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_ServiceDatabase = JSON.stringify({
    ...appConnection("service", database),
    ssl: false,
  });
});

describe("Service's migrator", () => {
  it("migrates Service's database and returns its latest migration", async () => {
    expect(await handler()).toEqual({
      migration: "2026122200_create_session_ends",
    });
  });

  it("seeds nothing, and still succeeds, when SEED is set", async () => {
    process.env.SEED = "true";
    try {
      expect(await handler()).toEqual({
        migration: "2026122200_create_session_ends",
      });
    } finally {
      delete process.env.SEED;
    }
  });
});
