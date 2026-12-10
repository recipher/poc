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

    await handler({
      Records: [{ messageId: "message-1", body: JSON.stringify(envelope) }],
    });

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

  it("applies an Entities Event from EventBridge to Account's Copy of Legal Entities", async () => {
    const envelope = {
      version: "0",
      id: "1f0c2b8e-55a4-4b8e-9a51-0a9d2b5e7c11",
      "detail-type": "Legal Entity added",
      source: "poc.entities",
      account: "123456789012",
      time: "2026-12-05T10:00:01Z",
      region: "eu-west-2",
      resources: [],
      detail: {
        id: "01KH0000000000000000000EG1",
        by,
        legalEntity: {
          id: "01KH00000000000000000000G9",
          legalName: "Acme Construction Ltd",
          country: "GB",
          registrationNumber: "01234567",
          accountId: "01KH00000000000000000000A1",
          archived: false,
          version: 1,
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
        .selectFrom("legalEntityCopies")
        .selectAll()
        .where("id", "=", "01KH00000000000000000000G9")
        .executeTakeFirst(),
    ).toEqual({
      id: "01KH00000000000000000000G9",
      accountId: "01KH00000000000000000000A1",
      legalName: "Acme Construction Ltd",
      country: "GB",
      registrationNumber: "01234567",
      archived: false,
      version: 1,
    });
  });
});
