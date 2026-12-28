// @vitest-environment node
import { createDb } from "@poc/db";
import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";
import { ukPayrollTeam } from "../app/test/operations-teams.ts";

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
  // A store nothing answers at, so every drain of the tuple outbox fails.
  process.env.SST_RESOURCE_EntitiesFgaWriter = JSON.stringify({
    apiUrl: "http://127.0.0.1:9",
    storeId: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
    modelId: "01ARZ3NDEKTSV4RRFFQ69G5FAX",
  });
});

describe("Entities' migrator", () => {
  it("migrates Entities' database, returning the latest migration's name", async () => {
    expect(await handler()).toEqual({
      migration: "2026122802_add_payroll_provider_overseas_basis",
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

  it("keeps the tuple outbox, and succeeds, when FGA doesn't answer", async () => {
    // The team there was before the outbox, as the backfill left it.
    await sql`insert into tuple_outbox (record_id, after) values (${ukPayrollTeam}, '{"type": "operations_team", "members": []}')`.execute(
      owner,
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await handler();

    expect(logged).toHaveBeenCalledWith(
      "Couldn't drain what the migrations and seed left; the sweep will.",
      expect.objectContaining({ name: "FgaWriteFailed" }),
    );
    logged.mockRestore();
    expect(
      await owner.selectFrom("tupleOutbox").select("recordId").execute(),
    ).toEqual([{ recordId: ukPayrollTeam }]);
  });

  it("publishes what the reseed announced, and keeps it in the outbox, and succeeds, when it can't", async () => {
    // Recipher Ltd, Archived, which the reseed restores and announces.
    await owner
      .updateTable("legalEntities")
      .set({ archived: true })
      .where("legalName", "=", "Recipher Ltd")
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
    ).toEqual([{ detailType: "Legal Entity restored" }]);
  });
});
