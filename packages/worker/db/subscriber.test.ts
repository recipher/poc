// @vitest-environment node
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { DB } from "./types.ts";

// SQS, through which a handed-back batch is put back on its queue, isn't
// here: a client that records what it's sent stands in.
const sqs = vi.hoisted(() => {
  process.env.POC_EVENTS_QUEUE_URL =
    "https://sqs.eu-west-2.amazonaws.com/123456789012/WorkerEvents";
  return { sent: [] as unknown[] };
});
vi.mock("@aws-sdk/client-sqs", () => ({
  SendMessageCommand: class {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  },
  SQSClient: class {
    async send(command: { input: unknown }) {
      sqs.sent.push(command.input);
      return {};
    }
  },
}));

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

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/**
 * `WorkerSubscriber`'s handler, loaded afresh, as a new container would,
 * with `POC_MAINTENANCE` set to `maintenance` when given.
 */
async function subscriber(maintenance?: object) {
  if (maintenance) vi.stubEnv("POC_MAINTENANCE", JSON.stringify(maintenance));
  vi.resetModules();
  const { handler } = await import("./subscriber.ts");
  return handler;
}

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

/** What SQS hands `WorkerSubscriber`: one Account Event, for `accountId`. */
function accountChanged(accountId: string) {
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
        id: accountId,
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
  return {
    Records: [
      {
        messageId: "message-1",
        body: JSON.stringify(envelope),
      },
    ],
  };
}

const copy = (id: string) =>
  db
    .selectFrom("accountCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

const since = "2026-12-10T09:00:00Z";

describe("WorkerSubscriber", () => {
  it("applies an Account Event from EventBridge to Worker's Copy", async () => {
    const handler = await subscriber();

    await handler(accountChanged("01KH00000000000000000000B1"));

    expect(await copy("01KH00000000000000000000B1")).toEqual({
      id: "01KH00000000000000000000B1",
      name: "Brightside Homes",
      country: "US",
      region: null,
      ownerEmail: "tom@x.test",
      memberEmails: [],
      archived: false,
      version: 7,
    });
  });

  it.each([
    ["Worker", { apps: { worker: { since } } }, "01KH00000000000000000000B2"],
    ["the suite", { suite: { since } }, "01KH00000000000000000000B3"],
  ])(
    "hands the batch back, writing nothing, while %s is under Maintenance",
    async (_, maintenance, accountId) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const handler = await subscriber(maintenance);

      await expect(handler(accountChanged(accountId))).resolves.toEqual({
        batchItemFailures: [],
      });
      // Put back on its queue, 15 minutes off, rather than failed.
      expect(sqs.sent.at(-1)).toMatchObject({
        QueueUrl:
          "https://sqs.eu-west-2.amazonaws.com/123456789012/WorkerEvents",
        DelaySeconds: 900,
      });

      expect(await copy(accountId)).toBeUndefined();
    },
  );

  it("applies the Event while only another App is under Maintenance", async () => {
    const handler = await subscriber({ apps: { account: { since } } });

    await handler(accountChanged("01KH00000000000000000000B4"));

    expect(await copy("01KH00000000000000000000B4")).toMatchObject({
      name: "Brightside Homes",
    });
  });
});
