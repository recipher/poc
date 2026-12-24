import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { removeNotes } from "../app/test/notes.ts";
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
  }); // An FgaWriter to a store nothing answers at, so every drain fails.
  process.env.SST_RESOURCE_FgaWriter = JSON.stringify({
    apiUrl: "http://127.0.0.1:9",
    storeId: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
    modelId: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
  });
});

afterEach(() => {
  delete process.env.SEED;
});

describe("Worker's migrator", () => {
  it("migrates Worker's database and returns its latest migration", async () => {
    expect(await handler()).toEqual({
      migration: "2026122800_add_worker_service_date",
    });
  });

  it("puts back the seed's Workers when SEED is set", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // Their History and Notes with them, as the seed adds each one's anew.
    await owner.deleteFrom("history").execute();
    await removeNotes(owner);
    await owner.deleteFrom("workers").execute();

    process.env.SEED = "true";
    await handler();

    const workers = await owner.selectFrom("workers").select("id").execute();
    expect(workers).toHaveLength(63);
    expect(error).toHaveBeenCalledWith(
      "Couldn't drain what the migrations and seed left; the sweep will.",
      expect.objectContaining({ name: "FgaWriteFailed" }),
    );
  });

  it("keeps the reseed's Events in the outbox, and succeeds, when it can't publish them", async () => {
    await owner
      .updateTable("workers")
      .set({ archived: true })
      .where("id", "=", "01KE5Q8600QHD3G5NVDNREMKPT")
      .execute();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    process.env.SEED = "true";
    // No Bus is linked here, so publishing fails (and no FgaWriter, so
    // draining the tuple outbox does too).
    await handler();

    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("publish"),
      expect.anything(),
    );
    logged.mockRestore();
    const events = await owner
      .selectFrom("outbox")
      .select("detailType")
      .execute();
    expect(events).toEqual([{ detailType: "Worker restored" }]);
  });

  it("keeps the tuple outbox, and succeeds, when it can't write to FGA", async () => {
    await owner
      .updateTable("workers")
      .set({ email: "sanne@visser.test" })
      .where("id", "=", "01KE5Q8600QHD3G5NVDNREMKPT")
      .execute();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    // FGA doesn't answer here, so the drain fails.
    expect(await handler()).toEqual({
      migration: "2026122800_add_worker_service_date",
    });

    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining("drain"),
      expect.anything(),
    );
    logged.mockRestore();
    const queued = await owner
      .selectFrom("tupleOutbox")
      .select("recordId")
      .where("recordId", "=", "01KE5Q8600QHD3G5NVDNREMKPT")
      .execute();
    expect(queued.length).toBeGreaterThan(0);
  });
});
