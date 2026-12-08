// @vitest-environment node
import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `HolidaysMigrator` gets when deployed, pointed at this file's
 * copy: `HolidaysCluster` (the master user, here the owner) and
 * `HolidaysDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("holidays", database);
  process.env.SST_RESOURCE_HolidaysCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_HolidaysDatabase = JSON.stringify({
    ...appConnection("holidays", database),
    ssl: false,
  });
});

describe("Holidays' migrator", () => {
  it("migrates Holidays' database, returning its latest migration", async () => {
    expect(await handler()).toEqual({
      migration: "2026120801_create_holidays_history",
    });
  });
});
