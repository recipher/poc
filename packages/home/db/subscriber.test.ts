// @vitest-environment node
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { handler } from "./subscriber.ts";
import type { DB } from "./types.ts";

// SQS, through which a handed-back batch is put back on its queue, isn't
// here: a client that records what it's sent stands in.
const sqs = vi.hoisted(() => {
  process.env.POC_EVENTS_QUEUE_URL =
    "https://sqs.eu-west-2.amazonaws.com/123456789012/HomeEvents";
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

/** The link `HomeSubscriber` gets, pointed at this file's copy. */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  process.env.SST_RESOURCE_HomeDatabase = JSON.stringify({
    ...appConnection("home", database),
    ssl: false,
  });
});

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

/**
 * What SQS hands a subscriber from its queue: a batch of one record,
 * carrying what EventBridge put there around an Event's detail.
 */
const envelope = (source: string, detailType: string, detail: object) => ({
  Records: [
    {
      messageId: "message-1",
      body: JSON.stringify({
        version: "0",
        id: "6a7e8feb-b491-4cf7-a9f1-bf3703467718",
        "detail-type": detailType,
        source,
        account: "123456789012",
        time: "2026-12-05T10:00:01Z",
        region: "eu-west-2",
        resources: [],
        detail,
      }),
    },
  ],
});

describe("HomeSubscriber", () => {
  it("applies a Worker Event from EventBridge to Home's Copy of Workers", async () => {
    await handler(
      envelope("poc.worker", "Worker archived", {
        id: "01KH0000000000000000000EW1",
        by,
        worker: {
          id: "01KH00000000000000000000W1",
          name: "Mia Novak",
          role: "Painter",
          location: "York",
          status: "Active",
          email: "mia.novak@example.com",
          country: "GB",
          startDate: "2026-02-02",
          accountId: null,
          archived: true,
          version: 4,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      }),
    );

    expect(
      await db
        .selectFrom("workerCopies")
        .selectAll()
        .where("id", "=", "01KH00000000000000000000W1")
        .executeTakeFirst(),
    ).toEqual({
      id: "01KH00000000000000000000W1",
      name: "Mia Novak",
      status: "Active",
      email: "mia.novak@example.com",
      country: "GB",
      accountId: null,
      payGroupId: null,
      startDate: "2026-02-02",
      leavingDate: null,
      archived: true,
      version: 4,
    });
  });

  it("applies an Account Event from EventBridge to Home's Copy of Accounts", async () => {
    await handler(
      envelope("poc.account", "Account changed", {
        id: "01KH0000000000000000000EA1",
        by,
        account: {
          id: "01KH00000000000000000000B1",
          name: "Brightside Homes",
          ownerEmail: "tom@x.test",
          country: "US",
          plan: "Team",
          status: "Churned",
          customerSince: "2021-06-30",
          seats: 24,
          archived: false,
          version: 7,
          updatedAt: "2026-12-05T10:00:00.000Z",
          updatedBy: by,
        },
      }),
    );

    expect(
      await db
        .selectFrom("accountCopies")
        .selectAll()
        .where("id", "=", "01KH00000000000000000000B1")
        .executeTakeFirst(),
    ).toEqual({
      id: "01KH00000000000000000000B1",
      name: "Brightside Homes",
      status: "Churned",
      ownerEmail: "tom@x.test",
      memberEmails: [],
      archived: false,
      version: 7,
    });
  });

  it("applies Track's Milestone changed from EventBridge to Home's Copy of Pay runs", async () => {
    const payRun = {
      id: "01KH00000000000000000000R1",
      payGroupId: "01KH00000000000000000000G1",
      cycleKind: "off-cycle",
      payDate: "2027-01-29",
      status: "in-progress",
      cycleArchived: false,
      milestones: [
        {
          id: "01KH00000000000000000000M1",
          name: "Payroll approval",
          plannedDate: "2027-01-27",
          state: "in-progress",
          position: 0,
        },
      ],
      version: 3,
    };

    await handler(
      envelope("poc.track", "Milestone changed", {
        id: "01KH0000000000000000000ER1",
        by,
        payRunId: payRun.id,
        payRun,
      }),
    );

    expect(
      await db
        .selectFrom("payRunCopies")
        .selectAll()
        .where("id", "=", payRun.id)
        .executeTakeFirst(),
    ).toEqual(payRun);
  });
});

describe("HomeSubscriber under Maintenance", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /**
   * `HomeSubscriber`'s handler, loaded afresh, as a new container would,
   * with `POC_MAINTENANCE` set to `maintenance`.
   */
  async function subscriber(maintenance: object) {
    vi.stubEnv("POC_MAINTENANCE", JSON.stringify(maintenance));
    vi.resetModules();
    const { handler } = await import("./subscriber.ts");
    return handler;
  }

  /** What SQS hands `HomeSubscriber`: one Account Event, for `accountId`. */
  const accountChurned = (accountId: string) =>
    envelope("poc.account", "Account changed", {
      id: "01KH0000000000000000000EA2",
      by,
      account: {
        id: accountId,
        name: "Brightside Homes",
        ownerEmail: "tom@x.test",
        country: "US",
        plan: "Team",
        status: "Churned",
        customerSince: "2021-06-30",
        seats: 24,
        archived: false,
        version: 7,
        updatedAt: "2026-12-05T10:00:00.000Z",
        updatedBy: by,
      },
    });

  const copy = (id: string) =>
    db
      .selectFrom("accountCopies")
      .select("status")
      .where("id", "=", id)
      .executeTakeFirst();

  const since = "2026-12-10T09:00:00Z";

  it.each([
    ["Home", { apps: { home: { since } } }, "01KH00000000000000000000M1"],
    ["the suite", { suite: { since } }, "01KH00000000000000000000M2"],
  ])(
    "hands the batch back, writing nothing, while %s is under Maintenance",
    async (_, maintenance, accountId) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const handler = await subscriber(maintenance);

      await expect(handler(accountChurned(accountId))).resolves.toEqual({
        batchItemFailures: [],
      });
      // Put back on its queue, 15 minutes off, rather than failed.
      expect(sqs.sent.at(-1)).toMatchObject({
        QueueUrl: "https://sqs.eu-west-2.amazonaws.com/123456789012/HomeEvents",
        DelaySeconds: 900,
      });

      expect(await copy(accountId)).toBeUndefined();
    },
  );

  it("applies the Event while only another App is under Maintenance", async () => {
    const handler = await subscriber({ apps: { account: { since } } });

    await handler(accountChurned("01KH00000000000000000000M3"));

    expect(await copy("01KH00000000000000000000M3")).toEqual({
      status: "Churned",
    });
  });
});
