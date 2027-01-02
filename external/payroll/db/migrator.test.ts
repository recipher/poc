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
 * The links `PayrollMigrator` gets when deployed, pointed at this file's
 * copy: `PayrollCluster` (the master user, here the owner) and
 * `PayrollDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("payroll", database);
  process.env.SST_RESOURCE_PayrollCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_PayrollDatabase = JSON.stringify({
    ...appConnection("payroll", database),
    ssl: false,
  });
});

describe("Payroll's migrator", { timeout: 30_000 }, () => {
  it("migrates Payroll's database, returning the latest migration's name", async () => {
    expect(await handler()).toEqual({
      migration: Object.keys(migrations).at(-1),
    });
  });

  it("sets payroll_app's password, so the server can connect as it", async () => {
    await handler();

    const app = createDb<DB>(
      JSON.parse(process.env.SST_RESOURCE_PayrollDatabase!),
    );
    try {
      const {
        rows: [{ user }],
      } = await sql<{ user: string }>`select current_user as user`.execute(app);
      expect(user).toBe("payroll_app");
    } finally {
      await app.destroy();
    }
  });
});
