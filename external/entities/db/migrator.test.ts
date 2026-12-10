// @vitest-environment node
import { createDb } from "@poc/db";
import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `EntitiesMigrator` gets when deployed, pointed at this file's
 * copy: `EntitiesCluster` (the master user, here the owner) and
 * `EntitiesDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("entities", database);
  process.env.SST_RESOURCE_EntitiesCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_EntitiesDatabase = JSON.stringify({
    ...appConnection("entities", database),
    ssl: false,
  });
});

describe("Entities' migrator", () => {
  it("migrates Entities' database, returning the latest migration's name", async () => {
    expect(await handler()).toEqual({
      migration: "2026121003_create_outbox",
    });
  });

  it("sets entities_app's password, so the server can connect as it", async () => {
    await handler();

    const app = createDb<DB>(
      JSON.parse(process.env.SST_RESOURCE_EntitiesDatabase!),
    );
    try {
      const {
        rows: [{ user }],
      } = await sql<{ user: string }>`select current_user as user`.execute(app);
      expect(user).toBe("entities_app");
    } finally {
      await app.destroy();
    }
  });
});
