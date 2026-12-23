// @vitest-environment node
import { createDb } from "@poc/db";
import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import { migrations } from "./migrations/index.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `TrackMigrator` gets when deployed, pointed at this file's
 * copy: `TrackCluster` (the master user, here the owner) and
 * `TrackDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("track", database);
  process.env.SST_RESOURCE_TrackCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_TrackDatabase = JSON.stringify({
    ...appConnection("track", database),
    ssl: false,
  });
});

describe("Track's migrator", { timeout: 30_000 }, () => {
  it("migrates Track's database, returning the latest migration's name", async () => {
    expect(await handler()).toEqual({
      migration: Object.keys(migrations).at(-1),
    });
  });

  it("sets track_app's password, so the server can connect as it", async () => {
    await handler();

    const app = createDb<DB>(
      JSON.parse(process.env.SST_RESOURCE_TrackDatabase!),
    );
    try {
      const {
        rows: [{ user }],
      } = await sql<{ user: string }>`select current_user as user`.execute(app);
      expect(user).toBe("track_app");
    } finally {
      await app.destroy();
    }
  });
});
