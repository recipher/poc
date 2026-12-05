import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { fixture, type FixtureDatabase } from "../test/fixture.ts";
import { appConnection, ownerConnection } from "./local/constants.ts";
import { migratorHandler } from "./migrator.ts";
import { testDb } from "./testing/index.ts";

const owner = await testDb<FixtureDatabase>({ owner: true });

/**
 * The links the deployed migrator gets, pointed at this file's copy: the
 * cluster's master user (here the owner) and the App's database link.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("fixture", database);
  process.env.SST_RESOURCE_FixtureCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_FixtureDatabase = JSON.stringify({
    ...appConnection("fixture", database),
    ssl: false,
  });
});

afterEach(() => {
  delete process.env.SEED;
});

const handler = migratorHandler(fixture);

async function names(): Promise<string[]> {
  const rows = await owner
    .selectFrom("things")
    .select("name")
    .orderBy("name")
    .execute();
  return rows.map(({ name }) => name);
}

describe("migratorHandler", () => {
  it("returns the latest migration's name, and is safe to run twice", async () => {
    expect(await handler()).toEqual({ migration: "2026120500_create_things" });
    expect(await handler()).toEqual({ migration: "2026120500_create_things" });
  });

  it("seeds only when SEED is set", async () => {
    await owner.deleteFrom("things").execute();

    await handler();
    expect(await names()).toEqual([]);

    process.env.SEED = "true";
    await handler();
    expect(await names()).toEqual(["50% off_cuts\\", "Spanner"]);
  });

  it("throws, and doesn't seed, when a migration fails", async () => {
    await owner.deleteFrom("things").execute();
    process.env.SEED = "true";

    const broken = migratorHandler({
      ...fixture,
      migrations: {
        ...fixture.migrations,
        "2026120501_broken": {
          async up() {
            throw new Error("Broken migration");
          },
        },
      },
    });

    await expect(broken()).rejects.toThrow("Broken migration");
    expect(await names()).toEqual([]);
  });

  it("throws when the seed fails", async () => {
    process.env.SEED = "true";

    const broken = migratorHandler({
      ...fixture,
      seed: async () => {
        throw new Error("Broken seed");
      },
    });

    await expect(broken()).rejects.toThrow("Broken seed");
  });
});
