// @vitest-environment node
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { beforeAll, describe, expect, it } from "vitest";

import { handler } from "./subscriber.ts";
import type { DB } from "./types.ts";

const db = await testDb<DB>();

/** The link `WorkerSubscriber` gets, pointed at this file's copy. */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  process.env.SST_RESOURCE_WorkerDatabase = JSON.stringify({
    ...appConnection("worker", database),
    ssl: false,
  });
});

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

describe("WorkerSubscriber", () => {
  it("applies an Account Event from EventBridge to Worker's Copy", async () => {
    const envelope = {
      version: "0",
      id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
      "detail-type": "Account changed",
      source: "poc.account",
      account: "123456789012",
      time: "2026-12-05T10:00:01Z",
      region: "eu-west-2",
      resources: [],
      detail: {
        id: "01KH0000000000000000000EA1",
        by,
        account: {
          id: "01KH00000000000000000000B1",
          name: "Brightside Homes",
          ownerEmail: "tom@x.test",
          country: "US",
          plan: "Team",
          status: "Active",
          customerSince: "2021-06-30",
          seats: 24,
          archived: false,
          version: 7,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      },
    };

    await handler({
      Records: [{ messageId: "message-1", body: JSON.stringify(envelope) }],
    });

    expect(
      await db
        .selectFrom("accountCopies")
        .selectAll()
        .where("id", "=", "01KH00000000000000000000B1")
        .executeTakeFirst(),
    ).toEqual({
      id: "01KH00000000000000000000B1",
      name: "Brightside Homes",
      country: "US",
      ownerEmail: "tom@x.test",
      archived: false,
      version: 7,
    });
  });
});
