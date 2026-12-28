// @vitest-environment node
import { createDb } from "@poc/db";
import {
  appConnection,
  ownerConnection,
  roleConnection,
} from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import { migrations } from "./migrations/index.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `FilesMigrator` gets when deployed, pointed at this file's
 * copy: `FilesCluster` (the master user, here the owner), `FilesDatabase`,
 * `FilesRetentionDatabase` and `FilesErasureDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("files", database);
  process.env.SST_RESOURCE_FilesCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_FilesDatabase = JSON.stringify({
    ...appConnection("files", database),
    ssl: false,
  });
  process.env.SST_RESOURCE_FilesRetentionDatabase = JSON.stringify({
    ...roleConnection("files_retention", database),
    ssl: false,
  });
  process.env.SST_RESOURCE_FilesErasureDatabase = JSON.stringify({
    ...roleConnection("files_erasure", database),
    ssl: false,
  });
});

describe("Files' migrator", { timeout: 30_000 }, () => {
  it("migrates Files' database, returning the latest migration's name", async () => {
    expect(await handler()).toEqual({
      migration: Object.keys(migrations).at(-1),
    });
  });

  it.each([
    ["files_app", "FilesDatabase"],
    ["files_retention", "FilesRetentionDatabase"],
    ["files_erasure", "FilesErasureDatabase"],
  ])("sets %s's password, so %s's holder can connect", async (role, link) => {
    await handler();

    const app = createDb<DB>(JSON.parse(process.env[`SST_RESOURCE_${link}`]!));
    try {
      const {
        rows: [{ user }],
      } = await sql<{ user: string }>`select current_user as user`.execute(app);
      expect(user).toBe(role);
    } finally {
      await app.destroy();
    }
  });
});
