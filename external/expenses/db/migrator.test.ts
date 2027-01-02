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
 * The links `ExpensesMigrator` gets when deployed, pointed at this file's
 * copy: `ExpensesCluster` (the master user, here the owner) and
 * `ExpensesDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("expenses", database);
  process.env.SST_RESOURCE_ExpensesCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_ExpensesDatabase = JSON.stringify({
    ...appConnection("expenses", database),
    ssl: false,
  });
});

describe("Expenses' migrator", { timeout: 30_000 }, () => {
  it("migrates Expenses' database, returning the latest migration's name", async () => {
    expect(await handler()).toEqual({
      migration: Object.keys(migrations).at(-1),
    });
  });

  it("sets expenses_app's password, so the server can connect as it", async () => {
    await handler();

    const app = createDb<DB>(
      JSON.parse(process.env.SST_RESOURCE_ExpensesDatabase!),
    );
    try {
      const {
        rows: [{ user }],
      } = await sql<{ user: string }>`select current_user as user`.execute(app);
      expect(user).toBe("expenses_app");
    } finally {
      await app.destroy();
    }
  });
});
