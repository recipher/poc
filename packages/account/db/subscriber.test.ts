// @vitest-environment node
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { handler } from "./subscriber.ts";
import type { DB } from "./types.ts";

const db = await testDb<DB>();

/** The link `AccountSubscriber` gets, pointed at this file's copy. */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  process.env.SST_RESOURCE_AccountDatabase = JSON.stringify({
    ...appConnection("account", database),
    ssl: false,
  });
});

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

describe("AccountSubscriber", () => {
  it("applies a Worker Event from EventBridge to Account's Copy of Workers", async () => {
    const envelope = {
      version: "0",
      id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
      "detail-type": "Worker changed",
      source: "poc.worker",
      account: "123456789012",
      time: "2026-12-05T10:00:01Z",
      region: "eu-west-2",
      resources: [],
      detail: {
        id: "01KH0000000000000000000EW1",
        by,
        worker: {
          id: "01KH00000000000000000000W9",
          name: "Mia Novak",
          role: "Painter",
          location: "York",
          status: "On leave",
          email: "mia.novak@example.com",
          country: "GB",
          startDate: "2026-02-02",
          accountId: "01KH00000000000000000000A1",
          archived: false,
          version: 4,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      },
    };

    await handler(envelope);

    expect(
      await db
        .selectFrom("workerCopies")
        .selectAll()
        .where("id", "=", "01KH00000000000000000000W9")
        .executeTakeFirst(),
    ).toEqual({
      id: "01KH00000000000000000000W9",
      name: "Mia Novak",
      role: "Painter",
      status: "On leave",
      country: "GB",
      accountId: "01KH00000000000000000000A1",
      archived: false,
      version: 4,
    });
  });
});
