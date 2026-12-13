// @vitest-environment node
import { createDb } from "@poc/db";
import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `TimeMigrator` gets when deployed, pointed at this file's
 * copy: `TimeCluster` (the master user, here the owner) and `TimeDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("time", database);
  process.env.SST_RESOURCE_TimeCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_TimeDatabase = JSON.stringify({
    ...appConnection("time", database),
    ssl: false,
  });
});

describe("Time's migrator", () => {
  it("migrates Time's database, returning the latest migration's name", async () => {
    expect(await handler()).toEqual({
      migration: "2026122900_add_worker_copies_leaving_date",
    });
  });

  it("sets time_app's password, so the server can connect as it", async () => {
    await handler();

    const app = createDb<DB>(
      JSON.parse(process.env.SST_RESOURCE_TimeDatabase!),
    );
    try {
      const {
        rows: [{ user }],
      } = await sql<{ user: string }>`select current_user as user`.execute(app);
      expect(user).toBe("time_app");
    } finally {
      await app.destroy();
    }
  });

  it("publishes what's in the outbox once it's seeded, and keeps it there, and succeeds, when it can't", async () => {
    await owner
      .insertInto("outbox")
      .values({
        id: "01KH00000000000000000000EM",
        source: "poc.time",
        detailType: "Type added",
        detail: JSON.stringify({ id: "01KH00000000000000000000EM" }),
      })
      .execute();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    process.env.SEED = "true";
    try {
      // No Bus is linked here, so publishing fails.
      await handler();
    } finally {
      delete process.env.SEED;
    }

    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("publish"),
      expect.anything(),
    );
    logged.mockRestore();
    expect(
      await owner.selectFrom("outbox").select("detailType").execute(),
    ).toEqual([{ detailType: "Type added" }]);
  });
});
