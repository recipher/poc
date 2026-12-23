// @vitest-environment node
import { appConnection } from "@poc/db/local/constants";
import { testDb } from "@poc/db/testing";
import { sql } from "kysely";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { trackDataOf } from "../app/test/data.ts";
import { scheduleEvent, scheduleRecord, testId } from "../app/test/events.ts";
import { handler } from "./subscriber.ts";
import type { DB } from "./types.ts";

// SQS, through which a handed-back batch is put back on its queue, isn't
// here: a client that records what it's sent stands in.
const sqs = vi.hoisted(() => {
  process.env.POC_EVENTS_QUEUE_URL =
    "https://sqs.eu-west-2.amazonaws.com/123456789012/TrackEvents";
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

// The platform's Bus isn't here either: a publisher that keeps what it's
// given stands in, for what the subscriber drains after each Event.
const bus = vi.hoisted(() => ({ published: [] as { detailType: string }[] }));
vi.mock("../app/lib/publisher.server.ts", () => ({
  publisher: {
    async publish(events: { detailType: string }[]) {
      bus.published.push(...events);
    },
  },
}));

const db = await testDb<DB>();

/** The link `TrackSubscriber` gets, pointed at this file's copy. */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  process.env.SST_RESOURCE_TrackDatabase = JSON.stringify({
    ...appConnection("track", database),
    ssl: false,
  });
});

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

/**
 * What SQS hands `TrackSubscriber` from `TrackEvents`: one record,
 * carrying an Event, Account's unless `source` says, as EventBridge put it
 * on the queue.
 */
const batch = (
  detailType: string,
  detail: unknown,
  source = "poc.account",
) => ({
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

/** An `Account changed` for the Account `id`, at `version`. */
const accountChanged = (id: string, version = 2) =>
  batch("Account changed", {
    id: "01KH0000000000000000000EA1",
    by,
    account: {
      id,
      name: "Acme Demolition",
      ownerEmail: "priyashah@recipher.co.uk",
      country: "GB",
      plan: "Team",
      status: "Active",
      customerSince: "2021-03-14",
      seats: 3,
      archived: false,
      version,
      updatedAt: "2026-12-05T10:00:00.000Z",
      updatedBy: by,
    },
  });

const copy = (id: string) =>
  db
    .selectFrom("accountCopies")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();

describe("TrackSubscriber", () => {
  it("applies an Account Event from its queue to Track's Copy of Accounts", async () => {
    await expect(
      handler(accountChanged("01KH2DJ200SHCYE5YWRWCEN6CD")),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(await copy("01KH2DJ200SHCYE5YWRWCEN6CD")).toEqual({
      id: "01KH2DJ200SHCYE5YWRWCEN6CD",
      name: "Acme Demolition",
      ownerEmail: "priyashah@recipher.co.uk",
      memberEmails: [],
      archived: false,
      version: 2,
    });
  });

  it("makes a Pay run of a Schedule approved, from its queue", async () => {
    const schedule = scheduleRecord({ payGroupId: testId("P") });
    const { detail } = scheduleEvent(schedule);

    await expect(
      handler(batch("Schedule approved", detail, "poc.entities")),
    ).resolves.toEqual({ batchItemFailures: [] });

    const track = trackDataOf(db);
    const held = await Promise.all(
      (await track.listPayRuns()).map(({ id }) => track.readPayRun(id)),
    );
    expect(held.map((payRun) => payRun?.scheduleId)).toContain(schedule.id);
  });

  it("publishes the Pay run added a Schedule left in the outbox, once applied", async () => {
    const schedule = scheduleRecord({ payGroupId: testId("P") });
    bus.published.length = 0;

    await handler(
      batch(
        "Schedule approved",
        scheduleEvent(schedule).detail,
        "poc.entities",
      ),
    );

    expect(bus.published.map(({ detailType }) => detailType)).toEqual([
      "Pay run added",
    ]);
  });

  it("acknowledges a detail-type it doesn't know, from a publisher a deploy ahead", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await expect(
      handler(batch("Account merged", { id: "01KH0000000000000000000EA2" })),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('"Account merged"'),
    );
    warn.mockRestore();
  });

  it("hands back a record it fails on, to be retried", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      handler(batch("Account changed", { id: "not an Account Event" })),
    ).resolves.toEqual({
      batchItemFailures: [{ itemIdentifier: "message-1" }],
    });
    error.mockRestore();
  });
});

describe("TrackSubscriber under Maintenance", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /**
   * `TrackSubscriber`'s handler, loaded afresh, as a new container would,
   * with `POC_MAINTENANCE` set to `maintenance`.
   */
  async function subscriber(maintenance: object) {
    vi.stubEnv("POC_MAINTENANCE", JSON.stringify(maintenance));
    vi.resetModules();
    const { handler } = await import("./subscriber.ts");
    return handler;
  }

  const since = "2026-12-10T09:00:00Z";

  it.each([
    ["Track", { apps: { track: { since } } }, "01KH00000000000000000000M1"],
    ["the suite", { suite: { since } }, "01KH00000000000000000000M2"],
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
          "https://sqs.eu-west-2.amazonaws.com/123456789012/TrackEvents",
        DelaySeconds: 900,
      });

      expect(await copy(accountId)).toBeUndefined();
    },
  );

  it("applies the Event while only another App is under Maintenance", async () => {
    const handler = await subscriber({ apps: { account: { since } } });

    await handler(accountChanged("01KH00000000000000000000M3"));

    expect(await copy("01KH00000000000000000000M3")).toMatchObject({
      version: 2,
    });
  });
});
