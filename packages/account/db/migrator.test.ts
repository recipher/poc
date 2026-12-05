import { appConnection, ownerConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { handler } from "./migrator.ts";
import type { DB } from "./types.ts";

const owner = await testDb<DB>({ owner: true });

/**
 * The links `AccountMigrator` gets when deployed, pointed at this file's
 * copy: `AccountCluster` (the master user, here the owner) and
 * `AccountDatabase`.
 */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(owner);
  const { user, ...cluster } = ownerConnection("account", database);
  process.env.SST_RESOURCE_AccountCluster = JSON.stringify({
    ...cluster,
    username: user,
  });
  process.env.SST_RESOURCE_AccountDatabase = JSON.stringify({
    ...appConnection("account", database),
    ssl: false,
  });
});

afterEach(() => {
  delete process.env.SEED;
});

describe("Account's migrator", () => {
  it("migrates Account's database and returns its latest migration", async () => {
    expect(await handler()).toEqual({
      migration: "2026120700_drop_account_country_default",
    });
  });

  it("puts back the seed's Accounts when SEED is set", async () => {
    await owner.deleteFrom("accounts").execute();

    process.env.SEED = "true";
    await handler();

    const accounts = await owner.selectFrom("accounts").select("id").execute();
    expect(accounts).toHaveLength(8);
  });
});
