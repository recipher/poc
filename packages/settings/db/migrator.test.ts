// @vitest-environment node
import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `SettingsMigrator` gets when deployed, pointed at this file's
 * copy: `SettingsCluster` (the master user, here the owner) and
 * `SettingsDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("settings", database);
  process.env.SST_RESOURCE_SettingsCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_SettingsDatabase = JSON.stringify({
    ...appConnection("settings", database),
    ssl: false,
  });
});

describe("Settings' migrator", () => {
  it("migrates Settings' database and returns its latest migration", async () => {
    expect(await handler()).toEqual({
      migration: "2026122000_create_email_change_refusals",
    });
  });

  it("seeds nothing when SEED is set, leaving Users' rows alone", async () => {
    await owner
      .insertInto("passwordLinks")
      .values({ userId: "auth0|ada", requestedAt: "2026-12-08T10:00:00Z" })
      .execute();

    process.env.SEED = "true";
    try {
      await handler();
    } finally {
      delete process.env.SEED;
    }

    expect(
      await owner.selectFrom("passwordLinks").select("userId").execute(),
    ).toEqual([{ userId: "auth0|ada" }]);
  });
});
