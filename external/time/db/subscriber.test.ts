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
    "https://sqs.eu-west-2.amazonaws.com/123456789012/TimeEvents";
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

/** The link `TimeSubscriber` gets, pointed at this file's copy. */
beforeAll(async () => {
  const {
    rows: [{ database }],
  } = await sql<{
    database: string;
  }>`select current_database() as database`.execute(db);
  process.env.SST_RESOURCE_TimeDatabase = JSON.stringify({
    ...appConnection("time", database),
    ssl: false,
  });
});

const by = { id: "auth0|1", name: "Bob", email: "bob@example.com" };

/**
 * What SQS hands `TimeSubscriber` from `TimeEvents`: one record,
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

describe("TimeSubscriber", () => {
  it("applies an Account Event from its queue to Time's Copy of Accounts", async () => {
    await expect(
      handler(accountChanged("01KH2DJ200SHCYE5YWRWCEN6CD")),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(await copy("01KH2DJ200SHCYE5YWRWCEN6CD")).toMatchObject({
      name: "Acme Demolition",
      ownerEmail: "priyashah@recipher.co.uk",
      version: 2,
    });
  });

  it("applies a Worker Event from its queue to Time's Copy of Workers", async () => {
    const id = "01KH00000000000000000000W9";

    await expect(
      handler(
        batch(
          "Worker changed",
          {
            id: "01KH0000000000000000000EA3",
            by,
            worker: {
              id,
              name: "Ada Lovelace",
              role: "Engineer",
              location: "London",
              status: "Active",
              email: "ada@example.com",
              country: "GB",
              startDate: "2026-01-05",
              accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
              payGroupId: "01KH00000000000000000000P1",
              archived: false,
              version: 3,
              updatedAt: "2026-12-05T10:00:00.000Z",
              updatedBy: by,
            },
          },
          "poc.worker",
        ),
      ),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(
      await db
        .selectFrom("workerCopies")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toMatchObject({
      id,
      name: "Ada Lovelace",
      email: "ada@example.com",
      accountId: "01KH2DJ200SHCYE5YWRWCEN6CD",
      version: 3,
    });
  });

  it("applies an Entities Event from its queue to Time's Copy of Pay groups", async () => {
    const id = "01KH0000000000000000000PG9";

    await expect(
      handler(
        batch(
          "Pay group archived",
          {
            id: "01KH0000000000000000000EA4",
            by,
            payGroup: {
              id,
              name: "Monthly",
              legalEntityId: "01KH0000000000000000000EN9",
              archived: true,
              version: 2,
              updatedAt: "2026-12-05T10:00:00.000Z",
              updatedBy: by,
            },
          },
          "poc.entities",
        ),
      ),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(
      await db
        .selectFrom("payGroupCopies")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toMatchObject({ id, archived: true, version: 2 });
  });

  it("applies a Working week Event from its queue to Time's Copy of Working weeks", async () => {
    const id = "01KH0000000000000000000WW9";

    await expect(
      handler(
        batch(
          "Working week announced",
          {
            id: "01KH0000000000000000000EA6",
            by,
            workingWeek: {
              id,
              country: "SA",
              days: [1, 2, 3, 4, 7],
              removed: false,
              version: 1,
              updatedAt: "2026-12-05T10:00:00.000Z",
              updatedBy: by,
            },
          },
          "poc.entities",
        ),
      ),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(
      await db
        .selectFrom("workingWeekCopies")
        .selectAll()
        .where("id", "=", id)
        .executeTakeFirst(),
    ).toEqual({
      id,
      country: "SA",
      days: [1, 2, 3, 4, 7],
      removed: false,
      version: 1,
    });
  });

  it("applies a Holidays snapshot from its queue to Time's Copy of Country-years", async () => {
    const holidays = [
      { name: "Christmas Day", date: "2041-12-25", regions: [] },
    ];

    await expect(
      handler(
        batch(
          "Holidays changed",
          {
            id: "01KH0000000000000000000EA5",
            country: "GB",
            year: 2041,
            version: 1,
            holidays,
          },
          "poc.holidays",
        ),
      ),
    ).resolves.toEqual({ batchItemFailures: [] });

    expect(
      await db
        .selectFrom("holidayCountryYears")
        .selectAll()
        .where("country", "=", "GB")
        .where("year", "=", 2041)
        .executeTakeFirst(),
    ).toEqual({ country: "GB", year: 2041, version: 1, holidays });
  });

  it.each([
    [
      "Worker note added",
      "poc.worker",
      {
        id: "01KH0000000000000000000EN1",
        by,
        worker: "01KH00000000000000000000W9",
      },
    ],
    [
      "Sync finished",
      "poc.holidays",
      {
        id: "01KH0000000000000000000EN2",
        by,
        year: 2026,
        outcome: "finished",
        counts: { added: 1, updated: 0, dropped: 0, kept: 0 },
        countries: { done: 1, failed: 0, total: 1 },
      },
    ],
  ])(
    "acknowledges %s, which Time doesn't copy",
    async (detailType, source, detail) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      await expect(handler(batch(detailType, detail, source))).resolves.toEqual(
        {
          batchItemFailures: [],
        },
      );

      expect(warn).toHaveBeenCalledWith(
        `Acknowledged "${detailType}" from ${source}: no Copy is kept of it`,
      );
    },
  );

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

describe("TimeSubscriber under Maintenance", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /**
   * `TimeSubscriber`'s handler, loaded afresh, as a new container would,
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
    ["Time", { apps: { time: { since } } }, "01KH00000000000000000000M1"],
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
        QueueUrl: "https://sqs.eu-west-2.amazonaws.com/123456789012/TimeEvents",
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
