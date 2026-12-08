import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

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
      migration: "2026121300_add_worker_history_reason",
    });
  });

  it("puts back the seed's Workers when SEED is set", async () => {
    // Their History with them, as the seed adds each one's anew.
    await owner.deleteFrom("history").execute();
    await owner.deleteFrom("workers").execute();

    process.env.SEED = "true";
    await handler();

    const workers = await owner.selectFrom("workers").select("id").execute();
    expect(workers).toHaveLength(48);
  });

  it("keeps the reseed's Events in the outbox, and succeeds, when it can't publish them", async () => {
    await owner
      .updateTable("workers")
      .set({ archived: true })
      .where("id", "=", "01KE5Q8600QHD3G5NVDNREMKPT")
      .execute();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    process.env.SEED = "true";
    // No Bus is linked here, so publishing fails.
    await handler();

    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    const events = await owner
      .selectFrom("outbox")
      .select("detailType")
      .execute();
    expect(events).toEqual([{ detailType: "Worker restored" }]);
  });
});
