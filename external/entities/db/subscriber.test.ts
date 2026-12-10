// @vitest-environment node
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { handler } from "./subscriber.ts";
import type { DB } from "./types.ts";

const db = await testDb<DB>();

/** The link `EntitiesSubscriber` gets, pointed at this file's copy. */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  process.env.SST_RESOURCE_EntitiesDatabase = JSON.stringify({
    ...appConnection("entities", database),
    ssl: false,
  });
});

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

/** An Account Event as EventBridge hands it to `EntitiesSubscriber`. */
const envelope = (detailType: string, detail: unknown) => ({
  version: "0",
  id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
  "detail-type": detailType,
  source: "poc.account",
  account: "123456789012",
  time: "2026-12-05T10:00:01Z",
  region: "eu-west-2",
  resources: [],
  detail,
});

describe("EntitiesSubscriber", () => {
  it("applies an Account Event from EventBridge to Entities' Copy of Accounts", async () => {
    await handler(
      envelope("Account changed", {
        id: "01KH0000000000000000000EA1",
        by,
        account: {
          id: "01KH2DJ200SHCYE5YWRWCEN6CD",
          name: "Acme Demolition",
          ownerEmail: "priyashah@recipher.co.uk",
          country: "GB",
          plan: "Team",
          status: "Active",
          customerSince: "2021-03-14",
          seats: 3,
          archived: false,
          version: 2,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      }),
    );

    expect(
      await db
        .selectFrom("accountCopies")
        .selectAll()
        .where("id", "=", "01KH2DJ200SHCYE5YWRWCEN6CD")
        .executeTakeFirst(),
    ).toEqual({
      id: "01KH2DJ200SHCYE5YWRWCEN6CD",
      name: "Acme Demolition",
      country: "GB",
      archived: false,
      version: 2,
    });
  });

  it("acknowledges a detail-type it doesn't know, from a publisher a deploy ahead", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(
      handler(envelope("Account merged", { id: "01KH0000000000000000000EA2" })),
    ).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('"Account merged"'),
    );
    warn.mockRestore();
  });
});
