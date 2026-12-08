// @vitest-environment node
import { createDb, type Connection } from "@poc/db";
import {
  appConnection,
  ownerConnection,
  roleConnection,
} from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `ServiceMigrator` gets when deployed, pointed at this file's
 * copy: `ServiceCluster` (the master user, here the owner),
 * `ServiceDatabase` and `ServiceRetentionDatabase`. The local password
 * stays, as `service_retention` is shared by every test file's copy.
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
  process.env.SST_RESOURCE_ServiceRetentionDatabase = JSON.stringify({
    ...roleConnection("service_retention", database),
    ssl: false,
  });
});

describe("Service's migrator", () => {
  it("migrates Service's database and returns its latest migration", async () => {
    expect(await handler()).toEqual({
      migration: "2026122300_index_page_views_received",
    });
  });

  it("lets service_retention, as `ServiceRetentionDatabase` gives it, delete Page views", async () => {
    await sql`revoke all on page_views from service_retention`.execute(owner);

    await handler();

    const retention = createDb<DB>(
      JSON.parse(
        process.env.SST_RESOURCE_ServiceRetentionDatabase!,
      ) as Connection,
      { max: 1 },
    );
    try {
      await retention
        .deleteFrom("pageViews")
        .where("userSub", "=", "auth0|nobody")
        .execute();
    } finally {
      await retention.destroy();
    }
  });

  it("seeds nothing, and still succeeds, when SEED is set", async () => {
    process.env.SEED = "true";
    try {
      expect(await handler()).toEqual({
        migration: "2026122300_index_page_views_received",
      });
    } finally {
      delete process.env.SEED;
    }
  });
});
